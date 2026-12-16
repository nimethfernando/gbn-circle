import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import {
  cleanHeadline,
  deriveTags,
  generateUniqueBlogSlug,
  sanitizeHumanProse,
} from '@/lib/editorialEngine';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const category = searchParams.get('category')?.trim();
    const status = searchParams.get('status')?.trim();
    const search = searchParams.get('search')?.trim();

    const where: Prisma.BlogWhereInput = {};

    if (category && category !== 'All') {
      where.category = { equals: category };
    }

    if (status === 'published') {
      where.published = true;
    } else if (status === 'draft') {
      where.published = false;
    }

    if (search) {
      where.OR = [
        { title: { contains: search } },
        { excerpt: { contains: search } },
        { authorName: { contains: search } },
      ];
    }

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

    const blogs = await prisma.blog.findMany({
      where,
      orderBy: [{ featured: 'desc' }, { createdAt: 'desc' }],
    });

    const normalizedBlogs = blogs.map((b) => ({
      ...b,
      image: legacyImageMap[(b.image || '').trim()] || b.image,
    }));

    return NextResponse.json({ success: true, data: normalizedBlogs });
  } catch (error) {
    console.error('Error fetching admin blogs:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to retrieve blogs' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const {
      title,
      slug: customSlug,
      excerpt,
      content,
      takeaways,
      tags,
      image,
      category = 'Networking & Trust',
      readTime = '5 min read',
      authorName = 'GBN Executive Board',
      authorRole = 'Global Business Network Leadership',
      published = true,
      featured = false,
    } = body;

    if (!title || !excerpt || !content) {
      return NextResponse.json(
        { success: false, message: 'Title, excerpt, and content are required' },
        { status: 400 }
      );
    }

    const cleanedTitle = cleanHeadline(title);
    const cleanedExcerpt = sanitizeHumanProse(excerpt, false);
    const cleanedContent = sanitizeHumanProse(content, true);
    const slug = await generateUniqueBlogSlug(customSlug?.trim() || cleanedTitle);

    // Format takeaways as string if array
    let formattedTakeaways: string | null = null;
    if (Array.isArray(takeaways)) {
      formattedTakeaways = JSON.stringify(
        takeaways.map((t) => sanitizeHumanProse(String(t), false)).filter(Boolean)
      );
    } else if (typeof takeaways === 'string' && takeaways.trim()) {
      formattedTakeaways = takeaways.trim();
    }

    let rawTags: string[] = [];
    if (Array.isArray(tags)) {
      rawTags = tags.map((t) => String(t));
    } else if (typeof tags === 'string' && tags.trim()) {
      rawTags = tags.split(',').map((t) => t.trim());
    }
    const finalTags = deriveTags(cleanedTitle, category.trim(), rawTags);

    const newBlog = await prisma.blog.create({
      data: {
        title: cleanedTitle,
        slug,
        excerpt: cleanedExcerpt,
        content: cleanedContent,
        takeaways: formattedTakeaways,
        tags: JSON.stringify(finalTags),
        image: image?.trim() || '/vision-wide-Dafp-BMf.jpg',
        category: category.trim(),
        readTime: readTime.trim(),
        authorName: authorName.trim(),
        authorRole: authorRole.trim(),
        published: Boolean(published),
        featured: Boolean(featured),
      },
    });

    return NextResponse.json(
      { success: true, message: 'Blog article created successfully', data: newBlog },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error creating blog article:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to create blog article' },
      { status: 500 }
    );
  }
}

