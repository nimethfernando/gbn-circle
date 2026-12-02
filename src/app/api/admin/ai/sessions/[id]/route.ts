import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdminAuth } from '@/lib/aiConfigHelper';
import { GeneratedBlogDraft } from '@/lib/aiProviders';

export const runtime = 'nodejs';

function parseBlog(raw: string | null): GeneratedBlogDraft | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as GeneratedBlogDraft;
  } catch {
    return null;
  }
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!(await requireAdminAuth())) {
      return NextResponse.json(
        { success: false, message: 'Administrative authentication required' },
        { status: 401 }
      );
    }

    const { id } = await params;

    const session = await prisma.aiChatSession.findUnique({
      where: { id },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!session) {
      return NextResponse.json(
        { success: false, message: 'Chat session not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        id: session.id,
        title: session.title,
        provider: session.provider,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        messages: session.messages.map((m) => ({
          id: m.id,
          sessionId: m.sessionId,
          role: m.role,
          mode: m.mode,
          content: m.content,
          generatedBlog: parseBlog(m.generatedBlog),
          generatedImage: m.generatedImage,
          publishedBlogId: m.publishedBlogId,
          createdAt: m.createdAt,
        })),
      },
    });
  } catch (error) {
    console.error('Error loading AI session:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to load chat session' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!(await requireAdminAuth())) {
      return NextResponse.json(
        { success: false, message: 'Administrative authentication required' },
        { status: 401 }
      );
    }

    const { id } = await params;
    const body = await req.json();
    const title = typeof body.title === 'string' ? body.title.trim() : '';

    if (!title) {
      return NextResponse.json(
        { success: false, message: 'Session title cannot be empty' },
        { status: 400 }
      );
    }

    const updated = await prisma.aiChatSession.update({
      where: { id },
      data: { title: title.slice(0, 120) },
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    console.error('Error renaming AI session:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to update chat session' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!(await requireAdminAuth())) {
      return NextResponse.json(
        { success: false, message: 'Administrative authentication required' },
        { status: 401 }
      );
    }

    const { id } = await params;
    await prisma.aiChatSession.delete({ where: { id } });

    return NextResponse.json({
      success: true,
      message: 'Chat session deleted from history',
    });
  } catch (error) {
    console.error('Error deleting AI session:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to delete chat session' },
      { status: 500 }
    );
  }
}
