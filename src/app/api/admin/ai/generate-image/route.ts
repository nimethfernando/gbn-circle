import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  getDecryptedAiConfig,
  requireAdminAuth,
} from '@/lib/aiConfigHelper';
import { GeneratedBlogDraft, generateAiImage } from '@/lib/aiProviders';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    if (!(await requireAdminAuth())) {
      return NextResponse.json(
        { success: false, message: 'Administrative authentication required' },
        { status: 401 }
      );
    }

    const config = await getDecryptedAiConfig();
    if (!config) {
      return NextResponse.json(
        {
          success: false,
          needsSetup: true,
          redirectTo: '/admin/ai',
          message: 'Please configure your AI API key first.',
        },
        { status: 400 }
      );
    }

    const body = await req.json();
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const aspectRatio = (['16:9', '1:1', '4:3', '9:16'].includes(body.aspectRatio)
      ? body.aspectRatio
      : '16:9') as '16:9' | '1:1' | '4:3' | '9:16';
    const messageId =
      typeof body.messageId === 'string' && body.messageId.trim()
        ? body.messageId.trim()
        : null;

    if (!prompt) {
      return NextResponse.json(
        { success: false, message: 'Please provide an image description prompt.' },
        { status: 400 }
      );
    }

    const result = await generateAiImage({
      provider: config.provider,
      apiKey: config.apiKey,
      imageModel: config.imageModel,
      customBaseUrl: config.customBaseUrl,
      prompt,
      aspectRatio,
    });

    // Auto-persist upgraded image model if fallback found a newer active model
    if (result.modelUsed && result.modelUsed !== config.imageModel) {
      await prisma.aiConfig
        .update({
          where: { id: 'default' },
          data: { imageModel: result.modelUsed },
        })
        .catch(() => {});
    }

    // If attaching directly to an existing AI blog draft message, update that message in DB
    if (messageId) {
      const existing = await prisma.aiChatMessage.findUnique({
        where: { id: messageId },
      });

      if (existing) {
        let updatedBlogJson = existing.generatedBlog;
        if (existing.generatedBlog) {
          try {
            const parsed = JSON.parse(existing.generatedBlog) as GeneratedBlogDraft;
            parsed.image = result.imageUrl;
            updatedBlogJson = JSON.stringify(parsed);
          } catch {
            // Keep existing JSON
          }
        }

        await prisma.aiChatMessage.update({
          where: { id: messageId },
          data: {
            generatedImage: result.imageUrl,
            generatedBlog: updatedBlogJson,
          },
        });
      }
    }

    return NextResponse.json({
      success: true,
      imageUrl: result.imageUrl,
      modelUsed: result.modelUsed,
      caption: result.caption,
    });
  } catch (error) {
    console.error('Error generating AI image:', error);
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error ? error.message : 'Failed to generate image',
      },
      { status: 502 }
    );
  }
}
