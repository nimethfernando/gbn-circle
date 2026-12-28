import { prisma } from '@/lib/prisma';
import { DEFAULT_DYNAMIC_TOKENS, getFullAiConfig } from '@/lib/aiConfigHelper';

let cachedTokens: { data: Record<string, string>; expiresAt: number } | null = null;

/**
 * Loads live platform {{token}} dynamic variables from AiConfig settings
 * combined with live database metrics (member_count, published_blogs, upcoming_events, current_year).
 * Cached for 60 seconds for ultra-fast public article rendering.
 */
export async function getPlatformDynamicTokens(
  bypassCache = false
): Promise<Record<string, string>> {
  const now = Date.now();
  if (!bypassCache && cachedTokens && cachedTokens.expiresAt > now) {
    return cachedTokens.data;
  }

  const tokens: Record<string, string> = {
    ...DEFAULT_DYNAMIC_TOKENS,
    current_year: String(new Date().getFullYear()),
  };

  try {
    const [fullCfg, memberCount, blogCount, eventCount] = await Promise.all([
      getFullAiConfig(),
      prisma.member.count({ where: { status: 'ACTIVE' } }).catch(() => 0),
      prisma.blog.count({ where: { published: true } }).catch(() => 0),
      prisma.event.count({ where: { status: 'PUBLISHED' } }).catch(() => 0),
    ]);

    tokens.member_count = String(memberCount);
    tokens.published_blogs = String(blogCount);
    tokens.upcoming_events = String(eventCount);

    for (const [k, v] of Object.entries(fullCfg.dynamicTokens || {})) {
      if (k.trim() && v.trim()) {
        tokens[k.trim().toLowerCase()] = v.trim();
      }
    }
  } catch {
    // Use safe defaults
  }

  cachedTokens = {
    data: tokens,
    expiresAt: now + 60_000,
  };

  return tokens;
}

export function clearDynamicTokenCache(): void {
  cachedTokens = null;
}

/**
 * Replaces {{token_name}} placeholders in article prose, excerpts, or headlines
 * with live platform values (case-insensitive key lookup).
 */
export function interpolateDynamicTokens(
  text: string,
  tokens: Record<string, string>
): string {
  if (!text || !text.includes('{{')) return text;
  const lowerMap = new Map<string, string>();
  for (const [k, v] of Object.entries(tokens)) {
    lowerMap.set(k.trim().toLowerCase(), v);
  }

  return text.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (match, key: string) => {
    const val = lowerMap.get(key.trim().toLowerCase());
    return val !== undefined ? val : match;
  });
}
