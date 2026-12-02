import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdminAuth } from '@/lib/aiConfigHelper';

export const runtime = 'nodejs';

export async function GET() {
  try {
    if (!(await requireAdminAuth())) {
      return NextResponse.json(
        { success: false, message: 'Administrative authentication required' },
        { status: 401 }
      );
    }

    const sessions = await prisma.aiChatSession.findMany({
      orderBy: { updatedAt: 'desc' },
      include: {
        _count: {
          select: { messages: true },
        },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            content: true,
            mode: true,
            generatedImage: true,
            generatedBlog: true,
            createdAt: true,
          },
        },
      },
    });

    const formatted = sessions.map((s) => {
      const lastMsg = s.messages[0];
      return {
        id: s.id,
        title: s.title,
        provider: s.provider,
        messageCount: s._count.messages,
        lastMessagePreview: lastMsg
          ? lastMsg.content.slice(0, 90)
          : 'Empty session',
        lastMode: lastMsg?.mode || 'blog',
        hasBlog: Boolean(lastMsg?.generatedBlog),
        hasImage: Boolean(lastMsg?.generatedImage),
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      };
    });

    return NextResponse.json({ success: true, data: formatted });
  } catch (error) {
    console.error('Error fetching AI sessions:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to load chat history' },
      { status: 500 }
    );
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

    const body = await req.json().catch(() => ({}));
    const title =
      typeof body.title === 'string' && body.title.trim()
        ? body.title.trim().slice(0, 120)
        : 'New AI Studio Session';

    const config = await prisma.aiConfig.findUnique({ where: { id: 'default' } });

    const session = await prisma.aiChatSession.create({
      data: {
        title,
        provider: config?.provider || 'gemini',
      },
    });

    return NextResponse.json(
      { success: true, data: session },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error creating AI session:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to create chat session' },
      { status: 500 }
    );
  }
}
