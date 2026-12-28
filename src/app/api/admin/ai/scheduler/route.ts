import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdminAuth } from '@/lib/aiConfigHelper';
import {
  DEFAULT_RECURRING_TOPICS,
  computeNextRunAt,
  runDueScheduledPosts,
} from '@/lib/aiScheduler';

export const runtime = 'nodejs';

async function getOrCreateScheduleConfig() {
  const existing = await prisma.aiScheduleConfig.findUnique({
    where: { id: 'default' },
  });
  if (existing) return existing;

  return prisma.aiScheduleConfig.create({
    data: {
      id: 'default',
      enabled: false,
      mode: 'interval',
      intervalHours: 24,
      dailyTimes: '09:00',
      timezoneOffsetMin: 330,
      defaultCategory: 'Auto',
      autoPublish: true,
      topicPool: JSON.stringify(DEFAULT_RECURRING_TOPICS),
    },
  });
}

export async function GET() {
  try {
    if (!(await requireAdminAuth())) {
      return NextResponse.json(
        { success: false, message: 'Administrative authentication required' },
        { status: 401 }
      );
    }

    const config = await getOrCreateScheduleConfig();
    const queue = await prisma.aiScheduledPost.findMany({
      orderBy: [{ status: 'asc' }, { scheduledFor: 'asc' }],
      take: 60,
    });

    let topicPool: string[] = DEFAULT_RECURRING_TOPICS;
    if (config.topicPool) {
      try {
        const parsed = JSON.parse(config.topicPool);
        if (Array.isArray(parsed) && parsed.length > 0) {
          topicPool = parsed.map((t) => String(t).trim()).filter(Boolean);
        }
      } catch {
        topicPool = DEFAULT_RECURRING_TOPICS;
      }
    }

    return NextResponse.json({
      success: true,
      config: {
        ...config,
        topicPool,
      },
      queue,
      defaultTopics: DEFAULT_RECURRING_TOPICS,
    });
  } catch (error) {
    console.error('Error loading AI scheduler:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to load auto-post scheduler' },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    if (!(await requireAdminAuth())) {
      return NextResponse.json(
        { success: false, message: 'Administrative authentication required' },
        { status: 401 }
      );
    }

    const body = await req.json();
    const enabled = Boolean(body.enabled);
    const mode = body.mode === 'daily' ? 'daily' : 'interval';
    const rawMinutes =
      typeof body.intervalMinutes === 'number' && !isNaN(body.intervalMinutes)
        ? body.intervalMinutes
        : (Number(body.intervalHours) || 24) * 60;
    const intervalMinutes = Math.max(5, Math.min(10080, Math.round(rawMinutes)));
    const intervalHours = Math.max(1, Math.min(168, Math.round(intervalMinutes / 60)));
    const dailyTimes =
      typeof body.dailyTimes === 'string' && body.dailyTimes.trim()
        ? body.dailyTimes.trim()
        : '09:00';
    const timezoneOffsetMin =
      typeof body.timezoneOffsetMin === 'number' && !isNaN(body.timezoneOffsetMin)
        ? body.timezoneOffsetMin
        : 330;
    const defaultCategory =
      typeof body.defaultCategory === 'string' && body.defaultCategory.trim()
        ? body.defaultCategory.trim()
        : 'Auto';
    const autoPublish = body.autoPublish !== false;

    let topicPoolArr: string[] = DEFAULT_RECURRING_TOPICS;
    if (Array.isArray(body.topicPool)) {
      const cleaned = body.topicPool.map((t: unknown) => String(t).trim()).filter(Boolean);
      if (cleaned.length > 0) topicPoolArr = cleaned;
    } else if (typeof body.topicPool === 'string' && body.topicPool.trim()) {
      const cleaned = body.topicPool
        .split('\n')
        .map((t: string) => t.trim())
        .filter(Boolean);
      if (cleaned.length > 0) topicPoolArr = cleaned;
    }

    const nextRunAt = enabled
      ? computeNextRunAt({
          mode,
          intervalMinutes,
          intervalHours,
          dailyTimes,
          timezoneOffsetMin,
        })
      : null;

    const updated = await prisma.aiScheduleConfig.upsert({
      where: { id: 'default' },
      create: {
        id: 'default',
        enabled,
        mode,
        intervalHours,
        intervalMinutes,
        dailyTimes,
        timezoneOffsetMin,
        defaultCategory,
        autoPublish,
        topicPool: JSON.stringify(topicPoolArr),
        nextRunAt,
      },
      update: {
        enabled,
        mode,
        intervalHours,
        intervalMinutes,
        dailyTimes,
        timezoneOffsetMin,
        defaultCategory,
        autoPublish,
        topicPool: JSON.stringify(topicPoolArr),
        nextRunAt,
      },
    });

    return NextResponse.json({
      success: true,
      message: enabled
        ? `Auto-Post Scheduler enabled! Next automatic post scheduled for ${nextRunAt?.toLocaleString()}.`
        : 'Recurring Auto-Post Scheduler paused.',
      config: {
        ...updated,
        topicPool: topicPoolArr,
      },
    });
  } catch (error) {
    console.error('Error saving AI schedule config:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to save schedule settings' },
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

    const body = await req.json();

    // Action 1: Manually trigger due posts OR run a specific queued post immediately
    if (body.action === 'run_due' || body.action === 'run_now') {
      const runResult = await runDueScheduledPosts({
        specificPostId:
          body.action === 'run_now' && typeof body.postId === 'string'
            ? body.postId
            : undefined,
        forceRecurring: Boolean(body.forceRecurring),
      });

      return NextResponse.json({
        success: runResult.errors.length === 0 || runResult.processedCount > 0,
        message:
          runResult.processedCount > 0
            ? `Published ${runResult.processedCount} scheduled article(s) automatically!`
            : runResult.errors.length > 0
              ? runResult.errors[0]
              : 'No scheduled posts are due right now.',
        ...runResult,
      });
    }

    // Action 2: Add a new topic to the future scheduled queue
    const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
    const instructions =
      typeof body.instructions === 'string' && body.instructions.trim()
        ? body.instructions.trim()
        : null;
    const category =
      typeof body.category === 'string' && body.category.trim()
        ? body.category.trim()
        : 'Auto';
    const autoPublish = body.autoPublish !== false;
    const scheduledForRaw = body.scheduledFor;
    const scheduledFor = scheduledForRaw ? new Date(scheduledForRaw) : new Date(Date.now() + 3600_000);

    if (!topic) {
      return NextResponse.json(
        { success: false, message: 'Please enter a topic for the scheduled post.' },
        { status: 400 }
      );
    }

    if (isNaN(scheduledFor.getTime())) {
      return NextResponse.json(
        { success: false, message: 'Please choose a valid schedule date and time.' },
        { status: 400 }
      );
    }

    const item = await prisma.aiScheduledPost.create({
      data: {
        topic,
        instructions,
        category,
        autoPublish,
        scheduledFor,
        status: 'PENDING',
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: `Queued "${topic}" for automatic generation!`,
        data: item,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error creating scheduled post:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to queue scheduled post' },
      { status: 500 }
    );
  }
}
