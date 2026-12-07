import { NextRequest, NextResponse } from 'next/server';
import path from 'path';
import fs from 'fs/promises';
import { prisma } from '@/lib/prisma';
import { requireAdminAuth } from '@/lib/aiConfigHelper';
import { GeneratedBlogDraft } from '@/lib/aiProviders';

export const runtime = 'nodejs';

const MAX_IMAGE_SIZE = 12 * 1024 * 1024; // 12 MB
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/svg+xml',
]);

const EXT_MAP: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
};

export async function POST(req: NextRequest) {
  try {
    if (!(await requireAdminAuth())) {
      return NextResponse.json(
        { success: false, message: 'Administrative authentication required' },
        { status: 401 }
      );
    }

    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const messageIdRaw = formData.get('messageId');
    const messageId =
      typeof messageIdRaw === 'string' && messageIdRaw.trim()
        ? messageIdRaw.trim()
        : null;

    if (!file || typeof file === 'string') {
      return NextResponse.json(
        { success: false, message: 'No image file was provided.' },
        { status: 400 }
      );
    }

    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Unsupported image format. Please upload a JPG, PNG, WEBP, GIF, or SVG image.',
        },
        { status: 400 }
      );
    }

    if (file.size > MAX_IMAGE_SIZE) {
      return NextResponse.json(
        {
          success: false,
          message: 'Image exceeds the 12 MB limit. Please choose a smaller file.',
        },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const ext = EXT_MAP[file.type] || '.png';
    const uniqueId = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
    const filename = `ai-upload-${uniqueId}${ext}`;
    const uploadDir = path.join(process.cwd(), 'public', 'uploads');

    let imageUrl: string;
    let savedToDisk = false;

    try {
      await fs.mkdir(uploadDir, { recursive: true });
      await fs.writeFile(path.join(uploadDir, filename), buffer);
      imageUrl = `/api/uploads/${filename}`;
      savedToDisk = true;
    } catch (fsErr) {
      console.warn(
        'Upload filesystem read-only; storing uploaded image as Data URL fallback:',
        fsErr
      );
      imageUrl = `data:${file.type};base64,${buffer.toString('base64')}`;
    }

    // Persist uploaded cover image onto the AI chat message in DB so it survives page reloads
    if (messageId) {
      const existing = await prisma.aiChatMessage.findUnique({
        where: { id: messageId },
      });

      if (existing) {
        let updatedBlogJson = existing.generatedBlog;
        if (existing.generatedBlog) {
          try {
            const parsed = JSON.parse(existing.generatedBlog) as GeneratedBlogDraft;
            parsed.image = imageUrl;
            updatedBlogJson = JSON.stringify(parsed);
          } catch {
            // Keep existing JSON
          }
        }

        await prisma.aiChatMessage.update({
          where: { id: messageId },
          data: {
            generatedImage: imageUrl,
            generatedBlog: updatedBlogJson,
          },
        });
      }
    }

    return NextResponse.json({
      success: true,
      imageUrl,
      savedToDisk,
      size: file.size,
    });
  } catch (error) {
    console.error('Error uploading AI studio cover image:', error);
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error ? error.message : 'Failed to upload image',
      },
      { status: 500 }
    );
  }
}
