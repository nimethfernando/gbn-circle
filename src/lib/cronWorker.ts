import cron from 'node-cron';
import { runDueScheduledPosts } from '@/lib/aiScheduler';
import { syncBlogNewsUpdates } from '@/lib/newsSync';

declare global {
  var __gbnBackgroundCronStarted: boolean | undefined;
}

/**
 * Starts the in-process background workers once per Node.js server lifetime:
 * - Every 1 minute (* * * * *): evaluates due scheduled blog posts & recurring auto-post queue
 * - Every hour (0 * * * *): syncs live external news wire headlines (Finnhub / Alpha Vantage / RSS)
 */
export function startBackgroundWorkers(): void {
  if (globalThis.__gbnBackgroundCronStarted) return;
  globalThis.__gbnBackgroundCronStarted = true;

  // 1-Minute Auto-Post Scheduler Worker (* * * * *)
  cron.schedule('* * * * *', async () => {
    try {
      const res = await runDueScheduledPosts({ maxBatch: 2 });
      if (res.processedCount > 0) {
        console.log(
          `[GBN Cron] Auto-published ${res.processedCount} scheduled article(s): ${res.publishedIds.join(', ')}`
        );
      }
    } catch (err) {
      console.warn(
        '[GBN Cron] Scheduler tick error:',
        err instanceof Error ? err.message : err
      );
    }
  });

  // Hourly News Wire Sync Worker (0 * * * *)
  cron.schedule('0 * * * *', async () => {
    try {
      const res = await syncBlogNewsUpdates({ maxBlogs: 6 });
      if (res.updatesAdded > 0) {
        console.log(
          `[GBN Cron] Synced ${res.updatesAdded} fresh news wire update(s) across ${res.blogsChecked} blogs (${res.providersUsed.join(', ')})`
        );
      }
    } catch (err) {
      console.warn(
        '[GBN Cron] News wire sync error:',
        err instanceof Error ? err.message : err
      );
    }
  });

  console.log(
    '[GBN Cron] In-process background workers started (1-minute blog scheduler + hourly news wire sync).'
  );
}
