import { prisma } from '@/lib/prisma';
import {
  generateFullEditorialArticle,
  getRecentBlogTitles,
} from '@/lib/editorialEngine';

export const DEFAULT_RECURRING_TOPICS = [
  'Building High-Trust Bilateral Trade Partnerships Between India and the UAE',
  'Why Tbilisi and the Caucasus Corridor Are Emerging Hubs for Mid-Market Exporters',
  'Executive Governance: Scaling Founder-Led Enterprises Past 100 Crore Turnover',
  'Family Office Direct Co-Investments: What Institutional Capital Looks For Today',
  'Architecting Resilient Cross-Border Supply Chains in Volatile Markets',
  'How Vetted Peer Masterminds Outperform Traditional Business Networking',
  'Structuring Sustainable Joint Ventures Across Multiple Jurisdictions',
  'Turning Commodity B2B Offerings Into Defensible Relationship-Driven Brands',
];

/**
 * Computes the next scheduled UTC Date for either:
 * - mode === 'interval': now + intervalHours
 * - mode === 'daily': next upcoming HH:MM slot from comma-separated dailyTimes in the given timezoneOffsetMin
 */
export function computeNextRunAt(params: {
  mode: string;
  intervalMinutes?: number;
  intervalHours?: number;
  dailyTimes: string;
  timezoneOffsetMin: number;
  fromDate?: Date;
}): Date {
  const now = params.fromDate || new Date();

  if (params.mode === 'daily') {
    const offsetMs = (params.timezoneOffsetMin || 0) * 60 * 1000;
    const localNow = new Date(now.getTime() + offsetMs);
    const parsedSlots = (params.dailyTimes || '09:00')
      .split(',')
      .map((s) => s.trim())
      .map((s) => {
        const m = s.match(/^(\d{1,2}):(\d{2})$/);
        if (!m) return null;
        const hh = Math.min(23, Math.max(0, Number(m[1])));
        const mm = Math.min(59, Math.max(0, Number(m[2])));
        return { hh, mm };
      })
      .filter((x): x is { hh: number; mm: number } => Boolean(x));

    const slots = parsedSlots.length > 0 ? parsedSlots : [{ hh: 9, mm: 0 }];
    const candidates: Date[] = [];

    for (const dayDelta of [0, 1]) {
      for (const slot of slots) {
        const localCandidate = new Date(
          Date.UTC(
            localNow.getUTCFullYear(),
            localNow.getUTCMonth(),
            localNow.getUTCDate() + dayDelta,
            slot.hh,
            slot.mm,
            0,
            0
          )
        );
        const utcCandidate = new Date(localCandidate.getTime() - offsetMs);
        if (utcCandidate.getTime() > now.getTime() + 60_000) {
          candidates.push(utcCandidate);
        }
      }
    }

    candidates.sort((a, b) => a.getTime() - b.getTime());
    if (candidates.length > 0) {
      return candidates[0];
    }
  }

  // Supports full 5 to 10080 minutes (5 min up to 7 days)
  const rawMinutes =
    params.intervalMinutes && params.intervalMinutes > 0
      ? params.intervalMinutes
      : (params.intervalHours || 24) * 60;
  const clampedMinutes = Math.max(5, Math.min(10080, Math.round(rawMinutes)));
  return new Date(now.getTime() + clampedMinutes * 60 * 1000);
}

let lastAutoTickMs = 0;
let isRunningScheduler = false;

/**
 * Processes due one-off queued posts (AiScheduledPost) AND recurring schedule slots (AiScheduleConfig).
 * Safe to invoke from cron, admin "Run Now" button, or throttled background ticks.
 */
export async function runDueScheduledPosts(options?: {
  specificPostId?: string;
  forceRecurring?: boolean;
  maxBatch?: number;
}): Promise<{
  processedCount: number;
  publishedIds: string[];
  errors: string[];
  skippedReason?: string;
}> {
  if (isRunningScheduler && !options?.specificPostId) {
    return {
      processedCount: 0,
      publishedIds: [],
      errors: [],
      skippedReason: 'Scheduler already running',
    };
  }

  isRunningScheduler = true;
  const publishedIds: string[] = [];
  const errors: string[] = [];
  const now = new Date();
  const maxBatch = options?.maxBatch ?? 3;

  try {
    // 1. Process specific queued post OR due PENDING queued posts
    const duePosts = options?.specificPostId
      ? await prisma.aiScheduledPost.findMany({
          where: { id: options.specificPostId },
        })
      : await prisma.aiScheduledPost.findMany({
          where: {
            status: 'PENDING',
            scheduledFor: { lte: now },
          },
          orderBy: { scheduledFor: 'asc' },
          take: maxBatch,
        });

    for (const item of duePosts) {
      // Atomic status claim so concurrent cron runs never double-publish
      const claimed = await prisma.aiScheduledPost.updateMany({
        where: {
          id: item.id,
          status: options?.specificPostId ? { in: ['PENDING', 'FAILED'] } : 'PENDING',
        },
        data: { status: 'PROCESSING', errorMessage: null },
      });
      if (claimed.count === 0) continue;

      try {
        const result = await generateFullEditorialArticle({
          topic: item.topic,
          instructions: item.instructions || undefined,
          category: item.category || 'Auto',
          generateImage: true,
        });

        const blog = await prisma.blog.create({
          data: {
            title: result.draft.title,
            slug: result.draft.slug,
            excerpt: result.draft.excerpt,
            content: result.draft.content,
            takeaways: JSON.stringify(result.draft.takeaways),
            tags: JSON.stringify(result.draft.tags),
            image: result.draft.image,
            category: result.draft.category,
            readTime: result.draft.readTime,
            authorName: result.draft.authorName,
            authorRole: result.draft.authorRole,
            published: Boolean(item.autoPublish),
            featured: false,
          },
        });

        await prisma.aiScheduledPost.update({
          where: { id: item.id },
          data: {
            status: 'PUBLISHED',
            publishedBlogId: blog.id,
            errorMessage: null,
          },
        });

        publishedIds.push(blog.id);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Scheduled generation failed';
        errors.push(`Post "${item.topic}": ${msg}`);
        await prisma.aiScheduledPost.update({
          where: { id: item.id },
          data: {
            status: 'FAILED',
            errorMessage: msg.slice(0, 500),
          },
        });
      }
    }

    // 2. Check recurring Auto-Post Schedule (only if no specificPostId was requested)
    if (!options?.specificPostId) {
      const schedCfg = await prisma.aiScheduleConfig.findUnique({
        where: { id: 'default' },
      });

      const isRecurringDue =
        schedCfg &&
        schedCfg.enabled &&
        (options?.forceRecurring ||
          !schedCfg.nextRunAt ||
          schedCfg.nextRunAt.getTime() <= now.getTime());

      if (isRecurringDue && schedCfg) {
        const nextRunAt = computeNextRunAt({
          mode: schedCfg.mode,
          intervalMinutes: schedCfg.intervalMinutes,
          intervalHours: schedCfg.intervalHours,
          dailyTimes: schedCfg.dailyTimes,
          timezoneOffsetMin: schedCfg.timezoneOffsetMin,
          fromDate: now,
        });

        // Advance nextRunAt BEFORE generating so concurrent invocations won't double-fire
        await prisma.aiScheduleConfig.update({
          where: { id: 'default' },
          data: { lastRunAt: now, nextRunAt },
        });

        // Pick a fresh topic from configured topicPool (avoiding recent headlines)
        let pool: string[] = [];
        if (schedCfg.topicPool) {
          try {
            const parsed = JSON.parse(schedCfg.topicPool);
            if (Array.isArray(parsed)) {
              pool = parsed.map((t) => String(t).trim()).filter(Boolean);
            }
          } catch {
            pool = schedCfg.topicPool
              .split('\n')
              .map((t) => t.trim())
              .filter(Boolean);
          }
        }
        if (pool.length === 0) {
          pool = DEFAULT_RECURRING_TOPICS;
        }

        const recent = (await getRecentBlogTitles(20)).map((t) => t.toLowerCase());
        const unused = pool.filter(
          (candidate) =>
            !recent.some(
              (r) =>
                r.includes(candidate.toLowerCase().slice(0, 24)) ||
                candidate.toLowerCase().includes(r.slice(0, 24))
            )
        );
        const chosenTopic =
          unused.length > 0
            ? unused[Math.floor(Math.random() * unused.length)]
            : pool[Math.floor(Math.random() * pool.length)];

        try {
          const result = await generateFullEditorialArticle({
            topic: chosenTopic,
            category: schedCfg.defaultCategory || 'Auto',
            generateImage: true,
          });

          const blog = await prisma.blog.create({
            data: {
              title: result.draft.title,
              slug: result.draft.slug,
              excerpt: result.draft.excerpt,
              content: result.draft.content,
              takeaways: JSON.stringify(result.draft.takeaways),
              tags: JSON.stringify(result.draft.tags),
              image: result.draft.image,
              category: result.draft.category,
              readTime: result.draft.readTime,
              authorName: result.draft.authorName,
              authorRole: result.draft.authorRole,
              published: Boolean(schedCfg.autoPublish),
              featured: false,
            },
          });

          // Log the auto-published recurring post into AiScheduledPost history for visibility
          await prisma.aiScheduledPost.create({
            data: {
              topic: chosenTopic,
              instructions: 'Published automatically by recurring Auto-Post Schedule',
              category: result.draft.category,
              autoPublish: Boolean(schedCfg.autoPublish),
              scheduledFor: now,
              status: 'PUBLISHED',
              publishedBlogId: blog.id,
            },
          });

          publishedIds.push(blog.id);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Recurring post failed';
          errors.push(`Recurring slot: ${msg}`);
        }
      }
    }

    return {
      processedCount: publishedIds.length,
      publishedIds,
      errors,
    };
  } finally {
    isRunningScheduler = false;
  }
}

/**
 * Lightweight, non-blocking background scheduler tick (throttled to at most once every 3 minutes)
 * so scheduled posts run smoothly on regular traffic in addition to the external GitHub cron.
 */
export function maybeTriggerBackgroundScheduler(): void {
  const nowMs = Date.now();
  if (isRunningScheduler || nowMs - lastAutoTickMs < 180_000) return;
  lastAutoTickMs = nowMs;

  runDueScheduledPosts({ maxBatch: 1 }).catch((err) => {
    console.warn('Background scheduler tick skipped:', err instanceof Error ? err.message : err);
  });
}
