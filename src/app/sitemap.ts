import type { MetadataRoute } from 'next';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

const BASE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://gbncircle.com').replace(
  /\/+$/,
  ''
);

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${BASE_URL}`, lastModified: new Date(), changeFrequency: 'weekly', priority: 1.0 },
    { url: `${BASE_URL}/about`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.8 },
    { url: `${BASE_URL}/community`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.8 },
    { url: `${BASE_URL}/leadership`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.8 },
    { url: `${BASE_URL}/events`, lastModified: new Date(), changeFrequency: 'daily', priority: 0.9 },
    { url: `${BASE_URL}/blogs`, lastModified: new Date(), changeFrequency: 'daily', priority: 0.95 },
    { url: `${BASE_URL}/members`, lastModified: new Date(), changeFrequency: 'weekly', priority: 0.7 },
    { url: `${BASE_URL}/contact`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.7 },
  ];

  let blogRoutes: MetadataRoute.Sitemap = [];
  let eventRoutes: MetadataRoute.Sitemap = [];

  try {
    const [blogs, events] = await Promise.all([
      prisma.blog.findMany({
        where: { published: true },
        orderBy: { updatedAt: 'desc' },
        select: { slug: true, updatedAt: true, featured: true },
      }),
      prisma.event.findMany({
        where: { status: 'PUBLISHED' },
        orderBy: { updatedAt: 'desc' },
        select: { id: true, updatedAt: true },
      }),
    ]);

    blogRoutes = blogs.map((b) => ({
      url: `${BASE_URL}/blogs/${b.slug}`,
      lastModified: b.updatedAt,
      changeFrequency: 'weekly',
      priority: b.featured ? 0.9 : 0.8,
    }));

    eventRoutes = events.map((ev) => ({
      url: `${BASE_URL}/events/${ev.id}`,
      lastModified: ev.updatedAt,
      changeFrequency: 'weekly',
      priority: 0.75,
    }));
  } catch (err) {
    console.warn('Sitemap DB query fallback:', err);
  }

  return [...staticRoutes, ...blogRoutes, ...eventRoutes];
}
