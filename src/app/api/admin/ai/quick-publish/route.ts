import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdminAuth } from '@/lib/aiConfigHelper';
import { generateFullEditorialArticle } from '@/lib/editorialEngine';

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
    const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
    const instructions =
      typeof body.instructions === 'string' ? body.instructions.trim() : '';
    const category =
      typeof body.category === 'string' ? body.category.trim() : 'Auto';
    const authorName =
      typeof body.authorName === 'string' && body.authorName.trim()
        ? body.authorName.trim()
        : undefined;
    const publishNow = body.publishNow !== false;
    const featured = Boolean(body.featured);

    if (!topic) {
      return NextResponse.json(
        { success: false, message: 'Please enter a topic or short instruction.' },
        { status: 400 }
      );
    }

    const result = await generateFullEditorialArticle({
      topic,
      instructions: instructions || undefined,
      category,
      authorName,
      generateImage: true,
    });

    if (!publishNow) {
      return NextResponse.json({
        success: true,
        published: false,
        message: 'Article draft ready for Live Preview & Editing!',
        draft: result.draft,
        meta: {
          providerUsed: result.providerUsed,
          modelUsed: result.modelUsed,
          imageModelUsed: result.imageModelUsed,
          usedFallbackWriter: result.usedFallbackWriter,
          usedImageFallback: result.usedImageFallback,
          recentCheckedCount: result.recentCheckedCount,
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
        message: `"${createdBlog.title}" is now LIVE on /blogs!`,
        blog: createdBlog,
        draft: result.draft,
        meta: {
          providerUsed: result.providerUsed,
          modelUsed: result.modelUsed,
          imageModelUsed: result.imageModelUsed,
          usedFallbackWriter: result.usedFallbackWriter,
          usedImageFallback: result.usedImageFallback,
          recentCheckedCount: result.recentCheckedCount,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error in 1-Click AI Blog Publisher:', error);
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error ? error.message : 'Failed to generate blog article',
      },
      { status: 500 }
    );
  }
}
