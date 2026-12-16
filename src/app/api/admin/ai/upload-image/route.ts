import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdminAuth } from '@/lib/aiConfigHelper';
import { GeneratedBlogDraft } from '@/lib/aiProviders';
import { persistMediaAsset } from '@/lib/mediaStorage';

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
    const persisted = await persistMediaAsset(buffer, file.type, 'ai-upload');
    const imageUrl = persisted.url;
    const savedToDisk = persisted.savedToDisk || persisted.savedToDb;

    // Persist uploaded cover image onto the AI chat message (and linked live blog if already published)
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

        // If this draft was already published to /blogs, keep the live Blog record in sync
        if (existing.publishedBlogId) {
          await prisma.blog
            .update({
              where: { id: existing.publishedBlogId },
              data: { image: imageUrl },
            })
            .catch(() => {});
        }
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
