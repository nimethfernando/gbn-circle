import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { maybeTriggerBackgroundScheduler } from '@/lib/aiScheduler';
import {
  getPlatformDynamicTokens,
  interpolateDynamicTokens,
} from '@/lib/tokenInterpolation';

export async function GET(request: NextRequest) {
  try {
    // Non-blocking throttled nudge for any due scheduled posts
    maybeTriggerBackgroundScheduler();
    const { searchParams } = new URL(request.url);
    const category = searchParams.get('category')?.trim();
    const search = searchParams.get('search')?.trim();
    const featured = searchParams.get('featured');

    const where: Prisma.BlogWhereInput = {
      published: true,
    };

    if (category && category !== 'All' && category !== 'all') {
      where.category = { equals: category };
    }

    if (featured === 'true') {
      where.featured = true;
    }

    if (search) {
      where.OR = [
        { title: { contains: search } },
        { excerpt: { contains: search } },
        { content: { contains: search } },
        { authorName: { contains: search } },
      ];
    }

    const [blogs, dynamicTokens] = await Promise.all([
      prisma.blog.findMany({
        where,
        orderBy: [{ featured: 'desc' }, { createdAt: 'desc' }],
        include: {
          _count: { select: { newsUpdates: true } },
        },
      }),
      getPlatformDynamicTokens(),
    ]);
    const interp = (s: string) => interpolateDynamicTokens(s, dynamicTokens);

    const fallbackImages = [
      '/vision-wide-Dafp-BMf.jpg',
      '/event-global-CKOLaEg2 (1).jpg',
      '/event-networking-BdmXOEy2 (1).jpg',
      '/event-leadership-C1eE1_9Q (1).jpg',
      '/event-leadership-C1eE1_9Q.jpg',
    ];

    const parsedBlogs = blogs.map((blog, idx) => {
      let takeaways: string[] = [];
      if (blog.takeaways) {
        try {
          takeaways = JSON.parse(blog.takeaways);
        } catch {
          takeaways = blog.takeaways
            .split('\n')
            .map((t) => t.trim())
            .filter(Boolean);
        }
      }

      let tags: string[] = [];
      if (blog.tags) {
        try {
          const parsedTags = JSON.parse(blog.tags);
          if (Array.isArray(parsedTags)) {
            tags = parsedTags.map((t) => String(t).trim()).filter(Boolean);
          }
        } catch {
          tags = blog.tags
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean);
        }
      }

      const interpolatedContent = interp(blog.content);
      const contentParagraphs = interpolatedContent
        .split('\n\n')
        .map((p) => p.trim())
        .filter(Boolean);

      // Resolve safe image (normalize legacy broken /images/* paths to actual public assets)
      const legacyImageMap: Record<string, string> = {
        '/images/hero-banner-clean.jpg': '/vision-wide-Dafp-BMf.jpg',
        '/images/vision-wide.jpg': '/vision-wide-Dafp-BMf.jpg',
        '/images/core-values-modern.jpg': '/event-global-CKOLaEg2 (1).jpg',
        '/images/event-global.jpg': '/event-global-CKOLaEg2 (1).jpg',
        '/images/blog-bay-leaf.jpg': '/event-networking-BdmXOEy2 (1).jpg',
        '/images/event-networking.jpg': '/event-networking-BdmXOEy2 (1).jpg',
        '/images/why-choose-modern.jpg': '/event-leadership-C1eE1_9Q (1).jpg',
        '/images/event-leadership.jpg': '/event-leadership-C1eE1_9Q (1).jpg',
      };

      let safeImage = (blog.image || '').trim();
      if (!safeImage) {
        safeImage = fallbackImages[idx % fallbackImages.length];
      } else if (legacyImageMap[safeImage]) {
        safeImage = legacyImageMap[safeImage];
      }

      return {
        ...blog,
        title: interp(blog.title),
        excerpt: interp(blog.excerpt),
        content: interpolatedContent,
        image: safeImage,
        date: blog.createdAt ? blog.createdAt.toISOString() : new Date().toISOString(),
        takeaways: takeaways.map((t) => interp(t)),
        tags,
        contentParagraphs,
        newsUpdatesCount: blog._count?.newsUpdates || 0,
      };
    });

    return NextResponse.json({ success: true, data: parsedBlogs });
  } catch (error) {
    console.error('Error fetching blogs:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to retrieve blogs' },
      { status: 500 }
    );
  }
}

