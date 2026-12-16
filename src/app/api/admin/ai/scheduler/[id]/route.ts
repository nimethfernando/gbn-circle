import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdminAuth } from '@/lib/aiConfigHelper';

export const runtime = 'nodejs';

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

    const updateData: Record<string, unknown> = {};
    if (typeof body.topic === 'string' && body.topic.trim()) {
      updateData.topic = body.topic.trim();
    }
    if (body.instructions !== undefined) {
      updateData.instructions =
        typeof body.instructions === 'string' && body.instructions.trim()
          ? body.instructions.trim()
          : null;
    }
    if (typeof body.category === 'string' && body.category.trim()) {
      updateData.category = body.category.trim();
    }
    if (body.autoPublish !== undefined) {
      updateData.autoPublish = Boolean(body.autoPublish);
    }
    if (body.scheduledFor) {
      const dt = new Date(body.scheduledFor);
      if (!isNaN(dt.getTime())) {
        updateData.scheduledFor = dt;
      }
    }
    if (body.status === 'PENDING') {
      updateData.status = 'PENDING';
      updateData.errorMessage = null;
    }

    const updated = await prisma.aiScheduledPost.update({
      where: { id },
      data: updateData,
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    console.error('Error updating scheduled post:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to update scheduled post' },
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
    await prisma.aiScheduledPost.delete({ where: { id } });

    return NextResponse.json({
      success: true,
      message: 'Scheduled item removed from queue.',
    });
  } catch (error) {
    console.error('Error deleting scheduled post:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to delete scheduled post' },
      { status: 500 }
    );
  }
}
