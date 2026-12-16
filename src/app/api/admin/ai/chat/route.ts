import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getFullAiConfig, requireAdminAuth } from '@/lib/aiConfigHelper';
import {
  AiChatMode,
  ChatHistoryTurn,
  GeneratedBlogDraft,
  generateTextOrBlog,
} from '@/lib/aiProviders';
import {
  generateCoverImageWithFailover,
  generateFullEditorialArticle,
  sanitizeHumanProse,
} from '@/lib/editorialEngine';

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

    const fullConfig = await getFullAiConfig();
    const activeProvider = fullConfig.orderedProviders[0]?.provider || 'built-in';

    const body = await req.json();
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const mode: AiChatMode =
      body.mode === 'image' || body.mode === 'chat' ? body.mode : 'blog';
    const requestedSessionId =
      typeof body.sessionId === 'string' && body.sessionId.trim()
        ? body.sessionId.trim()
        : null;
    const autoGenerateImage = body.autoGenerateImage !== false;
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
          provider: activeProvider,
        },
      });
      session = { ...created, messages: [] };
      createdNewSession = true;
    }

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

    const userMessage = await prisma.aiChatMessage.create({
      data: {
        sessionId: session.id,
        role: 'user',
        mode,
        content: prompt,
      },
    });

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
    let modelUsed = 'gbn-editorial-fallback';

    try {
      if (mode === 'image') {
        const imgResult = await generateCoverImageWithFailover({
          prompt,
          title: prompt,
          aspectRatio,
        });
        generatedImageUrl = imgResult.imageUrl;
        modelUsed = imgResult.modelUsed;
        assistantContent =
          imgResult.caption ||
          `Generated a high-resolution ${aspectRatio} visual using ${imgResult.modelUsed}. You can download it, copy its URL, or attach it as a blog cover.`;
      } else if (mode === 'blog') {
        const shouldAutoImg = autoGenerateImage && !attachedCoverImage;
        const editorial = await generateFullEditorialArticle({
          topic: prompt,
          category: preferredCategory,
          authorName: preferredAuthor,
          generateImage: shouldAutoImg,
          history: priorHistory,
          latestBlogDraft,
        });
        generatedBlog = editorial.draft;
        assistantContent = editorial.assistantReply;
        modelUsed = editorial.modelUsed;

        if (attachedCoverImage) {
          generatedImageUrl = attachedCoverImage;
          generatedBlog.image = attachedCoverImage;
        } else if (editorial.draft.image) {
          generatedImageUrl = editorial.draft.image;
        }
      } else {
        // Chat brainstorm mode with Dual AI Failover -> Built-in fallback
        let replied = false;
        for (const cfg of fullConfig.orderedProviders) {
          try {
            const textResult = await generateTextOrBlog({
              provider: cfg.provider,
              apiKey: cfg.apiKey,
              textModel: cfg.textModel,
              customBaseUrl: cfg.customBaseUrl,
              mode: 'chat',
              prompt,
              history: priorHistory,
              latestBlogDraft,
            });
            assistantContent = sanitizeHumanProse(textResult.assistantReply, true);
            modelUsed = textResult.modelUsed;
            replied = true;
            break;
          } catch {
            // Try backup provider
          }
        }
        if (!replied) {
          assistantContent =
            'Here are 5 high-impact editorial angles for GBN Circle members:\n\n1. India-UAE Bilateral Logistics & Trade Corridors for Mid-Market Manufacturers\n2. How Tbilisi and Georgia Simplify European Distribution for South Asian Exporters\n3. Why Vetted Peer Masterminds Outperform Open Digital Networking\n4. Family Office Direct Co-Investments: Preparing Your Balance Sheet for Patient Capital\n5. Structuring Resilient Cross-Border Joint Ventures Built on Accountability\n\nSwitch to 1-Click Publisher or Generate Blog to publish any of these in seconds!';
        }
      }
    } catch (providerErr) {
      await prisma.aiChatMessage.delete({ where: { id: userMessage.id } }).catch(() => {});
      if (createdNewSession) {
        await prisma.aiChatSession.delete({ where: { id: session.id } }).catch(() => {});
      }
      const message =
        providerErr instanceof Error
          ? providerErr.message
          : 'AI provider failed to generate response';
      return NextResponse.json({ success: false, message }, { status: 502 });
    }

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
      modelUsed,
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
