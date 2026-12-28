import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { requireAdminAuth } from '@/lib/aiConfigHelper';
import {
  getPlatformDynamicTokens,
  interpolateDynamicTokens,
} from '@/lib/tokenInterpolation';
import BlogDetailClient, {
  BlogDetailData,
  RelatedBlogCard,
} from '@/components/blogs/BlogDetailClient';

export const dynamic = 'force-dynamic';

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://gbncircle.com').replace(
  /\/+$/,
  ''
);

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

function resolveImage(raw: string | null | undefined, slug: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return `/api/media/banner/${slug}`;
  return LEGACY_IMAGE_MAP[trimmed] || trimmed;
}

function toAbsoluteUrl(imgPath: string): string {
  if (imgPath.startsWith('http://') || imgPath.startsWith('https://')) return imgPath;
  if (imgPath.startsWith('data:')) return `${SITE_URL}/vision-wide-Dafp-BMf.jpg`;
  return `${SITE_URL}${imgPath.startsWith('/') ? imgPath : `/${imgPath}`}`;
}

async function loadBlogForPage(slug: string, allowDraftPreview: boolean) {
  const blog = await prisma.blog.findUnique({
    where: { slug },
    include: {
      newsUpdates: {
        orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
        take: 5,
      },
    },
  });

  if (!blog) return null;
  if (!blog.published) {
    if (!allowDraftPreview) return null;
    const isAdmin = await requireAdminAuth();
    if (!isAdmin) return null;
  }

  return blog;
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ preview?: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const resolvedSearch = await searchParams;
  const blog = await loadBlogForPage(slug, resolvedSearch?.preview === 'true');

  if (!blog) {
    return {
      title: 'Article Not Found | GBN Circle',
    };
  }

  const tokens = await getPlatformDynamicTokens();
  const title = interpolateDynamicTokens(blog.title, tokens);
  const description = interpolateDynamicTokens(blog.excerpt, tokens);
  const image = toAbsoluteUrl(resolveImage(blog.image, blog.slug));

  let tags: string[] = [];
  if (blog.tags) {
    try {
      const parsed = JSON.parse(blog.tags);
      if (Array.isArray(parsed)) tags = parsed.map(String);
    } catch {
      tags = blog.tags.split(',').map((t) => t.trim()).filter(Boolean);
    }
  }

  return {
    title: `${title} | GBN Circle Perspectives`,
    description,
    keywords: tags.length > 0 ? tags : [blog.category, 'GBN Circle', 'Global Business Network'],
    alternates: {
      canonical: `${SITE_URL}/blogs/${blog.slug}`,
    },
    robots: blog.published ? { index: true, follow: true } : { index: false, follow: false },
    openGraph: {
      type: 'article',
      url: `${SITE_URL}/blogs/${blog.slug}`,
      title,
      description,
      publishedTime: blog.createdAt.toISOString(),
      modifiedTime: blog.updatedAt.toISOString(),
      authors: [blog.authorName],
      images: [{ url: image, width: 1280, height: 720, alt: title }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [image],
    },
  };
}

export default async function BlogDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ preview?: string }>;
}) {
  const { slug } = await params;
  const resolvedSearch = await searchParams;
  const previewRequested = resolvedSearch?.preview === 'true';

  const blog = await loadBlogForPage(slug, previewRequested);
  if (!blog) {
    notFound();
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

  const cleanTitle = interp(blog.title);
  const cleanExcerpt = interp(blog.excerpt);
  const cleanContent = interp(blog.content);
  const safeImage = resolveImage(blog.image, blog.slug);

  const articleData: BlogDetailData = {
    id: blog.id,
    slug: blog.slug,
    title: cleanTitle,
    excerpt: cleanExcerpt,
    category: blog.category,
    readTime: blog.readTime || '5 min read',
    dateFormatted: blog.createdAt.toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }),
    authorName: blog.authorName || 'GBN Executive Board',
    authorRole: blog.authorRole || 'Global Business Network Leadership',
    image: safeImage,
    featured: blog.featured,
    published: blog.published,
    takeaways,
    tags,
    faqItems,
    paragraphs: cleanContent
      .split('\n\n')
      .map((p) => p.trim())
      .filter(Boolean),
    newsUpdates: blog.newsUpdates.map((u) => ({
      id: u.id,
      headline: u.headline,
      source: u.source,
      url: u.url,
      publishedAt: u.publishedAt.toISOString(),
    })),
  };

  const relatedRows = await prisma.blog.findMany({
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

  const relatedCards: RelatedBlogCard[] = relatedRows.map((r) => ({
    id: r.id,
    slug: r.slug,
    title: interp(r.title),
    excerpt: interp(r.excerpt),
    category: r.category,
    readTime: r.readTime || '5 min read',
    image: resolveImage(r.image, r.slug),
    authorName: r.authorName || 'GBN Executive Board',
    dateFormatted: r.createdAt.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }),
  }));

  // Schema.org BlogPosting JSON-LD
  const blogPostingJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: cleanTitle,
    description: cleanExcerpt,
    image: [toAbsoluteUrl(safeImage)],
    datePublished: blog.createdAt.toISOString(),
    dateModified: blog.updatedAt.toISOString(),
    author: {
      '@type': 'Organization',
      name: articleData.authorName,
    },
    publisher: {
      '@type': 'Organization',
      name: 'GBN Circle — Global Business Network',
      url: SITE_URL,
      logo: {
        '@type': 'ImageObject',
        url: `${SITE_URL}/favicon.png`,
      },
    },
    keywords: tags.join(', '),
    articleSection: blog.category,
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': `${SITE_URL}/blogs/${blog.slug}`,
    },
  };

  // Optional Schema.org FAQPage JSON-LD (automatically injected for Q&A guides & articles with FAQs)
  const faqPageJsonLd =
    faqItems.length > 0
      ? {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: faqItems.map((item) => ({
            '@type': 'Question',
            name: item.question,
            acceptedAnswer: {
              '@type': 'Answer',
              text: item.answer,
            },
          })),
        }
      : null;

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(blogPostingJsonLd) }}
      />
      {faqPageJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(faqPageJsonLd) }}
        />
      )}
      <BlogDetailClient
        article={articleData}
        related={relatedCards}
        isDraftPreview={!blog.published}
      />
    </>
  );
}
