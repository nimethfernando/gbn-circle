import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs/promises';
import path from 'path';
import { prisma } from '@/lib/prisma';
import { buildThemedSvgMarkup } from '@/lib/editorialEngine';

export const runtime = 'nodejs';

/**
 * Serves live stored cover artwork for a blog slug OR dynamically generates
 * a clean, deterministic, text-free widescreen SVG editorial banner on the fly.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const cleanSlug = (slug || 'gbn-circle').replace(/[^a-zA-Z0-9_-]/g, '');

    const blog = await prisma.blog
      .findUnique({
        where: { slug: cleanSlug },
        select: { title: true, category: true, image: true },
      })
      .catch(() => null);

    // If the blog has a stored MediaAsset cover (/api/uploads/<filename>), serve it directly
    if (blog?.image && blog.image.startsWith('/api/uploads/')) {
      const filename = path.basename(blog.image);
      const filePath = path.join(process.cwd(), 'public', 'uploads', filename);
      try {
        const diskBuf = await fs.readFile(filePath);
        const ext = path.extname(filename).toLowerCase();
        const mime =
          ext === '.svg'
            ? 'image/svg+xml'
            : ext === '.png'
              ? 'image/png'
              : ext === '.webp'
                ? 'image/webp'
                : 'image/jpeg';
        return new NextResponse(new Uint8Array(diskBuf), {
          status: 200,
          headers: {
            'Content-Type': mime,
            'Cache-Control': 'public, max-age=3600',
          },
        });
      } catch {
        const asset = await prisma.mediaAsset
          .findUnique({ where: { filename } })
          .catch(() => null);
        if (asset?.data) {
          const buf = Buffer.from(asset.data, 'base64');
          return new NextResponse(new Uint8Array(buf), {
            status: 200,
            headers: {
              'Content-Type': asset.mimeType || 'image/jpeg',
              'Cache-Control': 'public, max-age=3600',
            },
          });
        }
      }
    }

    // Fallback: deterministic, crisp, text-free SVG vector banner for this slug
    const svg = buildThemedSvgMarkup(
      blog?.title || cleanSlug,
      blog?.category || 'Networking & Trust',
      true
    );

    return new NextResponse(svg, {
      status: 200,
      headers: {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
      },
    });
  } catch {
    const svg = buildThemedSvgMarkup('GBN Circle Perspective', 'Networking & Trust', true);
    return new NextResponse(svg, {
      status: 200,
      headers: {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
      },
    });
  }
}
