import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdminAuth } from '@/lib/aiConfigHelper';
import { GeneratedBlogDraft } from '@/lib/aiProviders';
import { generateCoverImageWithFailover } from '@/lib/editorialEngine';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    if (!(await requireAdminAuth())) {
      return NextResponse.json(
        { success: false, message: 'Administrative authentication required' },
        { status: 401 }
      );
    }

    const body = await req.json();
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : prompt;
    const category = typeof body.category === 'string' && body.category.trim() ? body.category.trim() : 'Networking & Trust';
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

    // 4-Tier Bulletproof Cover Artwork (Primary AI -> Backup AI -> Flux -> Openverse -> Custom SVG Banner)
    const result = await generateCoverImageWithFailover({
      prompt,
      title,
      category,
      aspectRatio,
    });

    // If attaching directly to an existing AI blog draft message, update that message (and live Blog if published)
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

        // If this draft was already published to /blogs, update the live Blog image immediately too
        if (existing.publishedBlogId) {
          await prisma.blog
            .update({
              where: { id: existing.publishedBlogId },
              data: { image: result.imageUrl },
            })
            .catch(() => {});
        }
      }
    }

    return NextResponse.json({
      success: true,
      imageUrl: result.imageUrl,
      modelUsed: result.modelUsed,
      caption: result.caption,
      usedFallback: Boolean(result.usedFallback),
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
