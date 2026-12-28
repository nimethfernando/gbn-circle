import { NextRequest, NextResponse } from 'next/server';
import { runDueScheduledPosts } from '@/lib/aiScheduler';
import { syncBlogNewsUpdates } from '@/lib/newsSync';

export const runtime = 'nodejs';

let lastCronNewsSyncMs = 0;

async function handleCronTick(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const forceNews = searchParams.get('syncNews') === 'true';

    const schedulerResult = await runDueScheduledPosts({ maxBatch: 2 });

    // Also perform hourly news wire sync when explicitly requested or >= 55 min since last sync
    let newsResult: Awaited<ReturnType<typeof syncBlogNewsUpdates>> | null = null;
    if (forceNews || Date.now() - lastCronNewsSyncMs >= 55 * 60 * 1000) {
      lastCronNewsSyncMs = Date.now();
      newsResult = await syncBlogNewsUpdates({ maxBlogs: 6 }).catch(() => null);
    }

    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      ...schedulerResult,
      newsSync: newsResult,
    });
  } catch (error) {
    console.error('AI Scheduler cron tick error:', error);
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : 'Cron execution failed',
      },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  return handleCronTick(req);
}

export async function POST(req: NextRequest) {
  return handleCronTick(req);
}
