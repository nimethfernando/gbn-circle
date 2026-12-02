import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdminAuth } from '@/lib/aiConfigHelper';
import { GeneratedBlogDraft, generateSlug } from '@/lib/aiProviders';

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
    const {
      messageId,
      title,
      slug: customSlug,
      excerpt,
      content,
      takeaways,
      image,
      category = 'Networking & Trust',
      readTime = '5 min read',
      authorName = 'GBN Executive Board',
      authorRole = 'Global Business Network Leadership',
      published = true,
      featured = false,
    } = body;

    if (!title?.trim() || !excerpt?.trim() || !content?.trim()) {
      return NextResponse.json(
        {
          success: false,
          message: 'Title, excerpt, and article content are required to publish.',
        },
        { status: 400 }
      );
    }

    let slug = customSlug?.trim() ? generateSlug(customSlug) : generateSlug(title);
    if (!slug) {
      slug = `ai-article-${Date.now()}`;
    }

    const existingSlug = await prisma.blog.findUnique({ where: { slug } });
    if (existingSlug) {
      slug = `${slug}-${Date.now().toString().slice(-4)}`;
    }

    let formattedTakeaways: string | null = null;
    if (Array.isArray(takeaways)) {
      const cleaned = takeaways.map((t) => String(t).trim()).filter(Boolean);
      if (cleaned.length > 0) {
        formattedTakeaways = JSON.stringify(cleaned);
      }
    } else if (typeof takeaways === 'string' && takeaways.trim()) {
      const lines = takeaways
        .split('\n')
        .map((t) => t.trim())
        .filter(Boolean);
      formattedTakeaways = lines.length > 0 ? JSON.stringify(lines) : null;
    }

    const finalImage =
      typeof image === 'string' && image.trim()
        ? image.trim()
        : '/vision-wide-Dafp-BMf.jpg';

    const newBlog = await prisma.blog.create({
      data: {
        title: title.trim(),
        slug,
        excerpt: excerpt.trim(),
        content: content.trim(),
        takeaways: formattedTakeaways,
        image: finalImage,
        category: String(category).trim() || 'Networking & Trust',
        readTime: String(readTime).trim() || '5 min read',
        authorName: String(authorName).trim() || 'GBN Executive Board',
        authorRole: String(authorRole).trim() || 'Global Business Network Leadership',
        published: Boolean(published),
        featured: Boolean(featured),
      },
    });

    // Link published blog ID back to the AI chat history message (and save final edited draft)
    if (typeof messageId === 'string' && messageId.trim()) {
      const existingMsg = await prisma.aiChatMessage.findUnique({
        where: { id: messageId.trim() },
      });

      if (existingMsg) {
        let updatedBlog: GeneratedBlogDraft | null = null;
        try {
          const prev = existingMsg.generatedBlog
            ? (JSON.parse(existingMsg.generatedBlog) as GeneratedBlogDraft)
            : null;
          updatedBlog = {
            ...(prev || {}),
            title: newBlog.title,
            slug: newBlog.slug,
            excerpt: newBlog.excerpt,
            content: newBlog.content,
            takeaways: formattedTakeaways ? JSON.parse(formattedTakeaways) : [],
            category: newBlog.category,
            readTime: newBlog.readTime,
            authorName: newBlog.authorName,
            authorRole: newBlog.authorRole,
            image: newBlog.image,
          };
        } catch {
          updatedBlog = null;
        }

        await prisma.aiChatMessage.update({
          where: { id: messageId.trim() },
          data: {
            publishedBlogId: newBlog.id,
            ...(updatedBlog ? { generatedBlog: JSON.stringify(updatedBlog) } : {}),
            ...(newBlog.image ? { generatedImage: newBlog.image } : {}),
          },
        });
      }
    }

    return NextResponse.json(
      {
        success: true,
        message: published
          ? 'Blog article published live to the Blog Page!'
          : 'Blog article saved as draft in Blogs CMS!',
        data: newBlog,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error publishing AI blog:', error);
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error ? error.message : 'Failed to publish blog article',
      },
      { status: 500 }
    );
  }
}
