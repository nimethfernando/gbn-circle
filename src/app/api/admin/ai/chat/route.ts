import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  getDecryptedAiConfig,
  requireAdminAuth,
} from '@/lib/aiConfigHelper';
import {
  AiChatMode,
  ChatHistoryTurn,
  GeneratedBlogDraft,
  generateAiImage,
  generateTextOrBlog,
} from '@/lib/aiProviders';

export const runtime = 'nodejs';

function safeParseBlog(raw: string | null): GeneratedBlogDraft | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as GeneratedBlogDraft;
  } catch {
    return null;
  }
}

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
          message: 'Please add your AI API key first before using AI Studio.',
        },
        { status: 400 }
      );
    }

    const body = await req.json();
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const mode: AiChatMode =
      body.mode === 'image' || body.mode === 'chat' ? body.mode : 'blog';
    const requestedSessionId =
      typeof body.sessionId === 'string' && body.sessionId.trim()
        ? body.sessionId.trim()
        : null;
    const autoGenerateImage = Boolean(body.autoGenerateImage);
    const aspectRatio = (['16:9', '1:1', '4:3', '9:16'].includes(body.aspectRatio)
      ? body.aspectRatio
      : '16:9') as '16:9' | '1:1' | '4:3' | '9:16';
    const preferredCategory =
      typeof body.category === 'string' ? body.category.trim() : undefined;
    const preferredAuthor =
      typeof body.authorName === 'string' ? body.authorName.trim() : undefined;
    const attachedCoverImage =
      typeof body.attachedCoverImage === 'string' &&
      body.attachedCoverImage.trim()
        ? body.attachedCoverImage.trim()
        : null;

    if (!prompt) {
      return NextResponse.json(
        { success: false, message: 'Please enter a prompt or topic.' },
        { status: 400 }
      );
    }

    // Create or load chat session
    let session = requestedSessionId
      ? await prisma.aiChatSession.findUnique({
          where: { id: requestedSessionId },
          include: {
            messages: {
              orderBy: { createdAt: 'asc' },
            },
          },
        })
      : null;

    let createdNewSession = false;
    if (!session) {
      const autoTitle =
        prompt.length > 60 ? `${prompt.slice(0, 57)}...` : prompt;
      const created = await prisma.aiChatSession.create({
        data: {
          title: autoTitle,
          provider: config.provider,
        },
      });
      session = { ...created, messages: [] };
      createdNewSession = true;
    }

    // Extract prior chat history + latest generated blog draft for multi-turn refinement
    const priorHistory: ChatHistoryTurn[] = session.messages.map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content,
      mode: m.mode,
      generatedBlog: safeParseBlog(m.generatedBlog),
    }));

    let latestBlogDraft: GeneratedBlogDraft | null = null;
    for (let i = priorHistory.length - 1; i >= 0; i--) {
      if (priorHistory[i].generatedBlog) {
        latestBlogDraft = priorHistory[i].generatedBlog || null;
        break;
      }
    }

    // Save the admin's user message to chat history first
    const userMessage = await prisma.aiChatMessage.create({
      data: {
        sessionId: session.id,
        role: 'user',
        mode,
        content: prompt,
      },
    });

    // If session had the generic title and this is the first message, rename it cleanly
    if (
      session.messages.length === 0 &&
      (session.title === 'New AI Session' ||
        session.title === 'New AI Studio Session')
    ) {
      const cleanTitle =
        prompt.length > 60 ? `${prompt.slice(0, 57)}...` : prompt;
      await prisma.aiChatSession.update({
        where: { id: session.id },
        data: { title: cleanTitle },
      });
      session.title = cleanTitle;
    }

    let assistantContent = '';
    let generatedBlog: GeneratedBlogDraft | null = null;
    let generatedImageUrl: string | null = null;
    let imageWarning: string | null = null;
    let modelUsed = config.textModel;
    let effectiveTextModel = config.textModel;
    let effectiveImageModel = config.imageModel;

    try {
      if (mode === 'image') {
        const imgResult = await generateAiImage({
          provider: config.provider,
          apiKey: config.apiKey,
          imageModel: config.imageModel,
          customBaseUrl: config.customBaseUrl,
          prompt,
          aspectRatio,
        });
        generatedImageUrl = imgResult.imageUrl;
        modelUsed = imgResult.modelUsed;
        if (!imgResult.usedFallback) {
          effectiveImageModel = imgResult.modelUsed;
        }
        assistantContent =
          imgResult.caption ||
          `Generated a high-resolution ${aspectRatio} image using ${imgResult.modelUsed}. You can download it, copy its URL, or attach it as a cover image for any blog draft.`;
      } else {
        const textResult = await generateTextOrBlog({
          provider: config.provider,
          apiKey: config.apiKey,
          textModel: config.textModel,
          customBaseUrl: config.customBaseUrl,
          mode,
          prompt,
          history: priorHistory,
          latestBlogDraft,
          preferredCategory,
          preferredAuthor,
        });

        assistantContent = textResult.assistantReply;
        generatedBlog = textResult.blog;
        modelUsed = textResult.modelUsed;
        effectiveTextModel = textResult.modelUsed;

        // If admin pre-uploaded/attached a cover image, attach it to the generated blog draft
        if (
          mode === 'blog' &&
          generatedBlog &&
          attachedCoverImage &&
          !autoGenerateImage
        ) {
          generatedImageUrl = attachedCoverImage;
          generatedBlog.image = attachedCoverImage;
        }

        // If blog mode + auto-generate cover image enabled
        if (mode === 'blog' && generatedBlog && autoGenerateImage) {
          try {
            const coverPrompt =
              generatedBlog.imagePrompt ||
              `Cinematic editorial photograph visually illustrating "${generatedBlog.title}" (${generatedBlog.category}): ${generatedBlog.excerpt.slice(0, 140)}, full-bleed, photorealistic, no text`;
            const imgResult = await generateAiImage({
              provider: config.provider,
              apiKey: config.apiKey,
              imageModel: config.imageModel,
              customBaseUrl: config.customBaseUrl,
              prompt: coverPrompt,
              aspectRatio: '16:9',
            });
            generatedImageUrl = imgResult.imageUrl;
            generatedBlog.image = imgResult.imageUrl;
            if (!imgResult.usedFallback) {
              effectiveImageModel = imgResult.modelUsed;
            }
          } catch (imgErr) {
            imageWarning =
              imgErr instanceof Error
                ? `Blog generated, but automatic cover image failed: ${imgErr.message}`
                : 'Blog generated, but cover image generation failed. You can retry image generation from the draft card.';
          }
        }
      }
    } catch (providerErr) {
      // Remove orphaned user message (and empty brand-new session) so history stays clean on errors
      await prisma.aiChatMessage.delete({ where: { id: userMessage.id } }).catch(() => {});
      if (createdNewSession) {
        await prisma.aiChatSession.delete({ where: { id: session.id } }).catch(() => {});
      }
      const message =
        providerErr instanceof Error
          ? providerErr.message
          : 'AI provider failed to generate response';
      return NextResponse.json(
        { success: false, message },
        { status: 502 }
      );
    }

    // Auto-persist upgraded fallback model in AiConfig so future requests skip deprecated models immediately
    if (
      effectiveTextModel !== config.textModel ||
      effectiveImageModel !== config.imageModel
    ) {
      await prisma.aiConfig
        .update({
          where: { id: 'default' },
          data: {
            textModel: effectiveTextModel,
            imageModel: effectiveImageModel,
          },
        })
        .catch(() => {});
    }

    // Save assistant response to chat history
    const assistantMessage = await prisma.aiChatMessage.create({
      data: {
        sessionId: session.id,
        role: 'assistant',
        mode,
        content: assistantContent,
        generatedBlog: generatedBlog ? JSON.stringify(generatedBlog) : null,
        generatedImage: generatedImageUrl,
      },
    });

    // Update session timestamp (and title to blog title on first blog generation!)
    const updatedTitle =
      session.messages.length === 0 && generatedBlog?.title
        ? generatedBlog.title.slice(0, 90)
        : session.title;

    await prisma.aiChatSession.update({
      where: { id: session.id },
      data: {
        title: updatedTitle,
        updatedAt: new Date(),
      },
    });

    return NextResponse.json({
      success: true,
      warning: imageWarning,
      modelUsed,
      activeConfig: {
        textModel: effectiveTextModel,
        imageModel: effectiveImageModel,
      },
      session: {
        id: session.id,
        title: updatedTitle,
        provider: session.provider,
      },
      userMessage: {
        id: userMessage.id,
        sessionId: userMessage.sessionId,
        role: userMessage.role,
        mode: userMessage.mode,
        content: userMessage.content,
        generatedBlog: null,
        generatedImage: null,
        publishedBlogId: null,
        createdAt: userMessage.createdAt,
      },
      assistantMessage: {
        id: assistantMessage.id,
        sessionId: assistantMessage.sessionId,
        role: assistantMessage.role,
        mode: assistantMessage.mode,
        content: assistantMessage.content,
        generatedBlog,
        generatedImage: assistantMessage.generatedImage,
        publishedBlogId: assistantMessage.publishedBlogId,
        createdAt: assistantMessage.createdAt,
      },
    });
  } catch (error) {
    console.error('Error in AI chat route:', error);
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error ? error.message : 'Failed to process AI request',
      },
      { status: 500 }
    );
  }
}
