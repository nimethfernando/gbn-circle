import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/aiConfigHelper';
import { syncBlogNewsUpdates } from '@/lib/newsSync';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    if (!(await requireAdminAuth())) {
      return NextResponse.json(
        { success: false, message: 'Administrative authentication required' },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const blogId =
      typeof body?.blogId === 'string' && body.blogId.trim()
        ? body.blogId.trim()
        : undefined;
    const maxBlogs =
      typeof body?.maxBlogs === 'number' && body.maxBlogs > 0
        ? Math.min(20, body.maxBlogs)
        : 6;

    const result = await syncBlogNewsUpdates({ blogId, maxBlogs });

    return NextResponse.json({
      success: true,
      message:
        result.updatesAdded > 0
          ? `Synced ${result.updatesAdded} live news update(s) across ${result.blogsChecked} blog(s) via ${result.providersUsed.join(', ')}.`
          : `Checked ${result.blogsChecked} blog(s) — all news updates are already up to date.`,
      ...result,
    });
  } catch (error) {
    console.error('Error syncing blog news wire:', error);
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error ? error.message : 'Failed to sync news wire updates',
      },
      { status: 500 }
    );
  }
}
