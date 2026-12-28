import { prisma } from '@/lib/prisma';
import { getFullAiConfig } from '@/lib/aiConfigHelper';

interface WireHeadline {
  headline: string;
  source: string;
  url: string;
  publishedAt: Date;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/<[^>]+>/g, '')
    .trim();
}

function extractSearchKeywords(title: string, category: string): string {
  const stop = new Set([
    'the', 'and', 'for', 'with', 'from', 'into', 'why', 'how', 'what', 'your',
    'that', 'this', 'through', 'modern', 'always', 'trumps', 'building', 'navigating',
    'anatomy', 'currency', 'blueprint', 'architecture', 'guide', 'executive',
  ]);
  const words = title
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !stop.has(w.toLowerCase()))
    .slice(0, 3);

  return words.length > 0 ? `${words.join(' ')} business` : `${category} global business`;
}

async function fetchFinnhubHeadlines(apiKey: string): Promise<WireHeadline[]> {
  try {
    const res = await fetch(
      `https://finnhub.io/api/v1/news?category=general&token=${encodeURIComponent(apiKey)}`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (!res.ok) return [];
    const items = (await res.json().catch(() => [])) as Array<{
      headline?: string;
      source?: string;
      url?: string;
      datetime?: number;
    }>;
    if (!Array.isArray(items)) return [];

    return items
      .filter((i) => i.headline && i.url)
      .slice(0, 12)
      .map((i) => ({
        headline: String(i.headline).slice(0, 185),
        source: String(i.source || 'Finnhub Wire').slice(0, 60),
        url: String(i.url),
        publishedAt: i.datetime ? new Date(i.datetime * 1000) : new Date(),
      }));
  } catch {
    return [];
  }
}

async function fetchAlphaVantageHeadlines(
  apiKey: string,
  query: string
): Promise<WireHeadline[]> {
  try {
    const topic = /trade|export|supply/i.test(query)
      ? 'economy_macro'
      : /capital|invest|wealth|finance/i.test(query)
        ? 'finance'
        : 'economy_fiscal';
    const res = await fetch(
      `https://www.alphavantage.co/query?function=NEWS_SENTIMENT&topics=${topic}&limit=8&apikey=${encodeURIComponent(apiKey)}`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (!res.ok) return [];
    const json = (await res.json().catch(() => ({}))) as {
      feed?: Array<{
        title?: string;
        source?: string;
        url?: string;
        time_published?: string;
      }>;
    };
    const feed = Array.isArray(json.feed) ? json.feed : [];
    return feed
      .filter((i) => i.title && i.url)
      .slice(0, 6)
      .map((i) => ({
        headline: String(i.title).slice(0, 185),
        source: String(i.source || 'Alpha Vantage').slice(0, 60),
        url: String(i.url),
        publishedAt: new Date(),
      }));
  } catch {
    return [];
  }
}

async function fetchGoogleNewsRssHeadlines(query: string): Promise<WireHeadline[]> {
  try {
    const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(
      query
    )}&hl=en-US&gl=US&ceid=US:en`;
    const res = await fetch(rssUrl, {
      headers: { 'User-Agent': 'GBNCircle-NewsWire/1.0 (+https://gbncircle.com)' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];

    const results: WireHeadline[] = [];
    for (const block of itemMatches.slice(0, 6)) {
      const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
      const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
      const pubMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
      const sourceMatch = block.match(/<source[^>]*>([\s\S]*?)<\/source>/i);

      const rawTitle = titleMatch ? decodeXmlEntities(titleMatch[1]) : '';
      const rawLink = linkMatch ? decodeXmlEntities(linkMatch[1]) : '';
      const rawSource = sourceMatch ? decodeXmlEntities(sourceMatch[1]) : 'Global Business Wire';
      const parsedDate = pubMatch ? new Date(decodeXmlEntities(pubMatch[1])) : new Date();

      if (rawTitle && rawLink.startsWith('http')) {
        // Strip trailing " - Source Name" suffix from Google News RSS titles
        const cleanTitle = rawTitle.replace(/\s+-\s+[^-]+$/, '').trim();
        results.push({
          headline: (cleanTitle || rawTitle).slice(0, 185),
          source: rawSource.slice(0, 60),
          url: rawLink,
          publishedAt: isNaN(parsedDate.getTime()) ? new Date() : parsedDate,
        });
      }
    }
    return results;
  } catch {
    return [];
  }
}

/**
 * Syncs live external business/market wire headlines (Finnhub -> Alpha Vantage -> Google/Yahoo Business RSS)
 * onto tracked published Blog records in BlogNewsUpdate.
 */
export async function syncBlogNewsUpdates(options?: {
  blogId?: string;
  maxBlogs?: number;
}): Promise<{
  blogsChecked: number;
  updatesAdded: number;
  providersUsed: string[];
}> {
  const fullCfg = await getFullAiConfig();
  const maxBlogs = options?.maxBlogs ?? 6;
  const providersUsed = new Set<string>();

  const targetBlogs = options?.blogId
    ? await prisma.blog.findMany({
        where: { id: options.blogId },
        select: { id: true, title: true, category: true },
      })
    : await prisma.blog.findMany({
        where: { published: true },
        orderBy: [{ featured: 'desc' }, { createdAt: 'desc' }],
        take: maxBlogs,
        select: { id: true, title: true, category: true },
      });

  if (targetBlogs.length === 0) {
    return { blogsChecked: 0, updatesAdded: 0, providersUsed: [] };
  }

  // Fetch general Finnhub batch once if configured
  let finnhubBatch: WireHeadline[] = [];
  if (fullCfg.finnhubApiKey) {
    finnhubBatch = await fetchFinnhubHeadlines(fullCfg.finnhubApiKey);
    if (finnhubBatch.length > 0) providersUsed.add('Finnhub');
  }

  let updatesAdded = 0;

  for (const blog of targetBlogs) {
    const query = extractSearchKeywords(blog.title, blog.category);
    const candidates: WireHeadline[] = [];

    // 1. Alpha Vantage topic news if configured
    if (fullCfg.alphaVantageApiKey) {
      const av = await fetchAlphaVantageHeadlines(fullCfg.alphaVantageApiKey, query);
      if (av.length > 0) {
        providersUsed.add('Alpha Vantage');
        candidates.push(...av);
      }
    }

    // 2. Topic-matched RSS headlines (zero-key global business wire)
    const rss = await fetchGoogleNewsRssHeadlines(query);
    if (rss.length > 0) {
      providersUsed.add('Business RSS Wire');
      candidates.push(...rss);
    }

    // 3. Supplement with Finnhub general business news if configured
    if (finnhubBatch.length > 0) {
      const keywords = query.toLowerCase().split(/\s+/).filter((w) => w.length >= 4);
      const matched = finnhubBatch.filter((item) =>
        keywords.some((kw) => item.headline.toLowerCase().includes(kw))
      );
      candidates.push(...(matched.length > 0 ? matched.slice(0, 3) : finnhubBatch.slice(0, 2)));
    }

    if (candidates.length === 0) continue;

    // Deduplicate against existing updates for this blog
    const existing = await prisma.blogNewsUpdate.findMany({
      where: { blogId: blog.id },
      orderBy: { publishedAt: 'desc' },
      select: { id: true, headline: true },
    });
    const existingSet = new Set(existing.map((e) => e.headline.toLowerCase()));

    const fresh = candidates
      .filter((c) => !existingSet.has(c.headline.toLowerCase()))
      .slice(0, 3);

    for (const item of fresh) {
      existingSet.add(item.headline.toLowerCase());
      await prisma.blogNewsUpdate.create({
        data: {
          blogId: blog.id,
          headline: item.headline,
          source: item.source,
          url: item.url,
          publishedAt: item.publishedAt,
        },
      });
      updatesAdded++;
    }

    // Keep only the latest 5 updates per blog so articles stay crisp
    const allForBlog = await prisma.blogNewsUpdate.findMany({
      where: { blogId: blog.id },
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
      select: { id: true },
    });
    if (allForBlog.length > 5) {
      const staleIds = allForBlog.slice(5).map((r) => r.id);
      await prisma.blogNewsUpdate.deleteMany({
        where: { id: { in: staleIds } },
      });
    }
  }

  return {
    blogsChecked: targetBlogs.length,
    updatesAdded,
    providersUsed: Array.from(providersUsed),
  };
}
