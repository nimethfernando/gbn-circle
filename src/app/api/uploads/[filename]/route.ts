import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs/promises';
import path from 'path';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';

const MIME_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
};

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ filename: string }> }
) {
  try {
    const { filename } = await params;
    const safeName = path.basename(filename || '');

    if (!safeName || safeName !== filename || safeName.startsWith('.')) {
      return NextResponse.json(
        { success: false, message: 'Invalid filename' },
        { status: 400 }
      );
    }

    const ext = path.extname(safeName).toLowerCase();
    const contentType = MIME_TYPES[ext];
    if (!contentType) {
      return NextResponse.json(
        { success: false, message: 'Unsupported file type' },
        { status: 400 }
      );
    }

    const filePath = path.join(process.cwd(), 'public', 'uploads', safeName);
    let fileBuffer: Buffer | null = null;
    let resolvedContentType = contentType;

    try {
      fileBuffer = await fs.readFile(filePath);
    } catch {
      // Disk cache miss (e.g. after Hostinger redeployment) — restore from MariaDB MediaAsset
      const asset = await prisma.mediaAsset.findUnique({
        where: { filename: safeName },
      });

      if (asset?.data) {
        fileBuffer = Buffer.from(asset.data, 'base64');
        if (asset.mimeType) {
          resolvedContentType = asset.mimeType;
        }
        // Best-effort repopulate disk cache so subsequent requests avoid DB round-trips
        const uploadDir = path.join(process.cwd(), 'public', 'uploads');
        fs.mkdir(uploadDir, { recursive: true })
          .then(() => fs.writeFile(filePath, fileBuffer!))
          .catch(() => {});
      }
    }

    if (!fileBuffer) {
      return NextResponse.json(
        { success: false, message: 'File not found' },
        { status: 404 }
      );
    }

    return new NextResponse(new Uint8Array(fileBuffer), {
      status: 200,
      headers: {
        'Content-Type': resolvedContentType,
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch {
    return NextResponse.json(
      { success: false, message: 'File not found' },
      { status: 404 }
    );
  }
}
