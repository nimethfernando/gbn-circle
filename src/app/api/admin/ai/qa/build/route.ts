import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdminAuth } from '@/lib/aiConfigHelper';
import { compileQaQueueToBlogDraft } from '@/lib/editorialEngine';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    if (!(await requireAdminAuth())) {
      return NextResponse.json(
        { success: false, message: 'Administrative authentication required' },
        { status: 401 }
      );
    }

    const body = await req.json();
    const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
    const category = typeof body.category === 'string' ? body.category.trim() : 'Auto';
    const publishNow = Boolean(body.publishNow);
    const featured = Boolean(body.featured);
    const rawItems = Array.isArray(body.items) ? body.items : [];

    const items = rawItems
      .map((item: Record<string, unknown>) => ({
        question: String(item?.question || '').trim(),
        shortAnswer: String(item?.shortAnswer || '').trim(),
        detailedAnswer: String(item?.detailedAnswer || '').trim(),
      }))
      .filter((i: { question: string }) => Boolean(i.question));

    if (!subject || items.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Please provide a subject and add at least one Q&A item to your queue.',
        },
        { status: 400 }
      );
    }

    const result = await compileQaQueueToBlogDraft({
      subject,
      items,
      category,
      generateImage: true,
    });

    if (!publishNow) {
      return NextResponse.json({
        success: true,
        published: false,
        message: 'Q&A guide prepared! Review and tweak it in the Live Preview Editor.',
        draft: result.draft,
        meta: {
          providerUsed: result.providerUsed,
          modelUsed: result.modelUsed,
          imageModelUsed: result.imageModelUsed,
          usedFallbackWriter: result.usedFallbackWriter,
          usedImageFallback: result.usedImageFallback,
        },
      });
    }

    const createdBlog = await prisma.blog.create({
      data: {
        title: result.draft.title,
        slug: result.draft.slug,
        excerpt: result.draft.excerpt,
        content: result.draft.content,
        takeaways: JSON.stringify(result.draft.takeaways),
        tags: JSON.stringify(result.draft.tags),
        faqItems:
          result.draft.faqItems && result.draft.faqItems.length > 0
            ? JSON.stringify(result.draft.faqItems)
            : null,
        image: result.draft.image,
        category: result.draft.category,
        readTime: result.draft.readTime,
        authorName: result.draft.authorName,
        authorRole: result.draft.authorRole,
        published: true,
        featured,
      },
    });

    return NextResponse.json(
      {
        success: true,
        published: true,
        message: `Q&A Guide "${createdBlog.title}" published live to /blogs!`,
        blog: createdBlog,
        draft: result.draft,
        meta: {
          providerUsed: result.providerUsed,
          modelUsed: result.modelUsed,
          imageModelUsed: result.imageModelUsed,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error building Q&A blog guide:', error);
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error ? error.message : 'Failed to build Q&A guide',
      },
      { status: 500 }
    );
  }
}
