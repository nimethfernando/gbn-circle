import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdminAuth } from '@/lib/aiConfigHelper';
import {
  getPlatformDynamicTokens,
  interpolateDynamicTokens,
} from '@/lib/tokenInterpolation';

export const runtime = 'nodejs';

const LEGACY_IMAGE_MAP: Record<string, string> = {
  '/images/hero-banner-clean.jpg': '/vision-wide-Dafp-BMf.jpg',
  '/images/vision-wide.jpg': '/vision-wide-Dafp-BMf.jpg',
  '/images/core-values-modern.jpg': '/event-global-CKOLaEg2 (1).jpg',
  '/images/event-global.jpg': '/event-global-CKOLaEg2 (1).jpg',
  '/images/blog-bay-leaf.jpg': '/event-networking-BdmXOEy2 (1).jpg',
  '/images/event-networking.jpg': '/event-networking-BdmXOEy2 (1).jpg',
  '/images/why-choose-modern.jpg': '/event-leadership-C1eE1_9Q (1).jpg',
  '/images/event-leadership.jpg': '/event-leadership-C1eE1_9Q (1).jpg',
};

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const { searchParams } = new URL(request.url);
    const previewRequested = searchParams.get('preview') === 'true';

    const blog = await prisma.blog.findUnique({
      where: { slug },
      include: {
        newsUpdates: {
          orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
          take: 5,
        },
      },
    });

    if (!blog) {
      return NextResponse.json(
        { success: false, message: 'Blog article not found' },
        { status: 404 }
      );
    }

    if (!blog.published) {
      const isAdmin = previewRequested && (await requireAdminAuth());
      if (!isAdmin) {
        return NextResponse.json(
          { success: false, message: 'Blog article not found' },
          { status: 404 }
        );
      }
    }

    const tokens = await getPlatformDynamicTokens();
    const interp = (s: string) => interpolateDynamicTokens(s, tokens);

    let takeaways: string[] = [];
    if (blog.takeaways) {
      try {
        const parsed = JSON.parse(blog.takeaways);
        takeaways = Array.isArray(parsed)
          ? parsed.map((t) => interp(String(t).trim())).filter(Boolean)
          : [interp(blog.takeaways)];
      } catch {
        takeaways = blog.takeaways
          .split('\n')
          .map((t) => interp(t.trim()))
          .filter(Boolean);
      }
    }

    let tags: string[] = [];
    if (blog.tags) {
      try {
        const parsed = JSON.parse(blog.tags);
        if (Array.isArray(parsed)) {
          tags = parsed.map((t) => String(t).trim()).filter(Boolean);
        }
      } catch {
        tags = blog.tags.split(',').map((t) => t.trim()).filter(Boolean);
      }
    }

    let faqItems: Array<{ question: string; answer: string }> = [];
    if (blog.faqItems) {
      try {
        const parsed = JSON.parse(blog.faqItems);
        if (Array.isArray(parsed)) {
          faqItems = parsed
            .filter((item) => item?.question && item?.answer)
            .map((item) => ({
              question: interp(String(item.question).trim()),
              answer: interp(String(item.answer).trim()),
            }));
        }
      } catch {
        faqItems = [];
      }
    }

    const interpolatedContent = interp(blog.content);
    const contentParagraphs = interpolatedContent
      .split('\n\n')
      .map((p) => p.trim())
      .filter(Boolean);

    const rawImg = (blog.image || '').trim();
    const safeImage =
      LEGACY_IMAGE_MAP[rawImg] || rawImg || `/api/media/banner/${blog.slug}`;

    const related = await prisma.blog.findMany({
      where: { published: true, id: { not: blog.id } },
      orderBy: [{ featured: 'desc' }, { createdAt: 'desc' }],
      take: 3,
      select: {
        id: true,
        slug: true,
        title: true,
        excerpt: true,
        category: true,
        readTime: true,
        image: true,
        authorName: true,
        createdAt: true,
      },
    });

    return NextResponse.json({
      success: true,
      isDraftPreview: !blog.published,
      data: {
        ...blog,
        title: interp(blog.title),
        excerpt: interp(blog.excerpt),
        content: interpolatedContent,
        image: safeImage,
        takeaways,
        tags,
        faqItems,
        contentParagraphs,
        date: blog.createdAt.toISOString(),
      },
      related: related.map((r) => ({
        ...r,
        title: interp(r.title),
        excerpt: interp(r.excerpt),
        image:
          LEGACY_IMAGE_MAP[(r.image || '').trim()] ||
          (r.image || '').trim() ||
          `/api/media/banner/${r.slug}`,
      })),
    });
  } catch (error) {
    console.error('Error fetching single blog:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to retrieve blog article' },
      { status: 500 }
    );
  }
}
