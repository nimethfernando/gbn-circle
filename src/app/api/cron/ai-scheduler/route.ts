import { NextResponse } from 'next/server';
import { runDueScheduledPosts } from '@/lib/aiScheduler';

export const runtime = 'nodejs';

async function handleCronTick() {
  try {
    const result = await runDueScheduledPosts({ maxBatch: 2 });
    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      ...result,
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

export async function GET() {
  return handleCronTick();
}

export async function POST() {
  return handleCronTick();
}
