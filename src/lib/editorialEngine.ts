import { prisma } from '@/lib/prisma';
import { getFullAiConfig } from '@/lib/aiConfigHelper';
import {
  BLOG_CATEGORIES,
  ChatHistoryTurn,
  GeneratedBlogDraft,
  generateAiImage,
  generateFallbackTopicImage,
  generateSlug,
  generateTextOrBlog,
  invokeProviderCompletion,
} from '@/lib/aiProviders';
import { persistMediaAsset } from '@/lib/mediaStorage';

export interface QaQuestionItem {
  id: string;
  question: string;
  shortAnswer: string;
  detailedAnswer: string;
}

export interface FaqJsonLdItem {
  question: string;
  answer: string;
}

export interface EditorialBlogResult {
  draft: GeneratedBlogDraft & {
    tags: string[];
    image: string;
    faqItems?: FaqJsonLdItem[];
  };
  assistantReply: string;
  providerUsed: string;
  modelUsed: string;
  imageModelUsed: string;
  usedFallbackWriter: boolean;
  usedImageFallback: boolean;
  recentCheckedCount: number;
}

/**
 * Strips casual instruction wrappers like "Write a blog about..." so headlines,
 * slugs, and cover artwork focus purely on the true editorial subject.
 */
export function extractRealSubject(rawInput: string): string {
  let clean = (rawInput || '').trim().replace(/^["'“”]+|["'“”]+$/g, '');

  const fillerPatterns = [
    /^(?:please\s+)?(?:can you\s+|could you\s+)?(?:write|create|generate|draft|make|compose|publish|prepare)\s+(?:me\s+)?(?:an?\s+)?(?:detailed\s+|executive\s+|professional\s+|human-sounding\s+|engaging\s+|comprehensive\s+)?(?:blog(?:\s+post|\s+article)?|article|post|essay|guide|piece|perspective)\s+(?:about|on|regarding|covering|explaining|for|titled)\s+/i,
    /^(?:please\s+)?(?:blog|article|post)\s+(?:about|on|regarding|for)\s*[:\-]?\s+/i,
    /^(?:topic|subject)\s*[:\-]\s*/i,
  ];

  for (const re of fillerPatterns) {
    clean = clean.replace(re, '').trim();
  }

  clean = clean.replace(/[.?!]+$/, '').trim();
  if (!clean) return rawInput.trim() || 'High-Trust Cross-Border Executive Leadership';

  // Capitalize first letter cleanly
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/**
 * Human-Style Cleanup Filter:
 * Removes robotic AI markdown stars (**), underscores (__), backticks (`),
 * markdown hashes (##), code fences, and awkward conversational preambles
 * while preserving clean section headings, smooth paragraphs, and tidy bullets.
 */
export function sanitizeHumanProse(raw: string, preserveLineBreaks = true): string {
  if (!raw) return '';
  let text = String(raw).replace(/\r\n/g, '\n');

  // Remove code fences completely
  text = text.replace(/```[\s\S]*?```/g, (block) =>
    block.replace(/^```[^\n]*\n?/, '').replace(/\n?```$/, '')
  );

  // Convert markdown links [Label](url) -> Label
  text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1');

  // Strip bold/italic/code wrappers
  text = text.replace(/\*\*\*([^*]+)\*\*\*/g, '$1');
  text = text.replace(/\*\*([^*]+)\*\*/g, '$1');
  text = text.replace(/__([^_]+)__/g, '$1');
  text = text.replace(/(^|[\s(])\*([^*\n]+)\*(?=$|[\s.,;:!? )])/g, '$1$2');
  text = text.replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s.,;:!? )])/g, '$1$2');
  text = text.replace(/`([^`]+)`/g, '$1');

  // Strip stray leftover double asterisks or markdown hashes at line start
  text = text.replace(/\*\*/g, '');
  text = text.replace(/^\s*#{1,6}\s+/gm, '');

  // Normalize robotic list markers at line start to clean bullets or plain text
  text = text.replace(/^\s*[-*]\s+/gm, '• ');

  // Remove generic chatbot preambles if present on line 1
  text = text.replace(
    /^(?:sure[,!.]?\s*|certainly[,!.]?\s*|here(?:'s| is)\s+(?:your|the|a)\s+(?:blog|article|draft|guide)[^:\n]*:\s*)/i,
    ''
  );

  if (!preserveLineBreaks) {
    return text.replace(/\s+/g, ' ').trim();
  }

  // Normalize blank lines so paragraphs stay crisp
  return text
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function cleanHeadline(raw: string): string {
  return sanitizeHumanProse(raw, false)
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .replace(/^Title:\s*/i, '')
    .trim();
}

export function estimateReadTime(content: string): string {
  const words = content.split(/\s+/).filter(Boolean).length;
  const mins = Math.max(3, Math.ceil(words / 185));
  return `${mins} min read`;
}

export function deriveTags(title: string, category: string, rawTags?: string[]): string[] {
  const cleaned = (rawTags || [])
    .map((t) => sanitizeHumanProse(t, false).replace(/^#/, '').trim())
    .filter((t) => t.length >= 2 && t.length <= 36);

  if (cleaned.length >= 3) {
    return Array.from(new Set(cleaned)).slice(0, 5);
  }

  const defaults = [category, 'GBN Circle', 'Executive Insights'];
  const stop = new Set([
    'the', 'and', 'for', 'with', 'from', 'into', 'how', 'why', 'what', 'your', 'that',
    'this', 'through', 'modern', 'building', 'navigating', 'guide', 'blog', 'article',
  ]);
  const titleKeywords = title
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !stop.has(w.toLowerCase()))
    .slice(0, 3)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());

  return Array.from(new Set([...cleaned, ...titleKeywords, ...defaults])).slice(0, 5);
}

/**
 * Generates a collision-free SEO slug using clean incremental counters (-2, -3, -4...)
 * whenever a similar title already exists in the Blog table.
 */
export async function generateUniqueBlogSlug(
  titleOrSlug: string,
  excludeBlogId?: string
): Promise<string> {
  const base = generateSlug(extractRealSubject(titleOrSlug)) || 'gbn-perspective';
  let candidate = base;
  let counter = 2;

  while (counter < 100) {
    const existing = await prisma.blog.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });
    if (!existing || (excludeBlogId && existing.id === excludeBlogId)) {
      return candidate;
    }
    candidate = `${base}-${counter}`;
    counter++;
  }

  return `${base}-${Date.now().toString().slice(-4)}`;
}

/**
 * Fetches the latest 20 blog titles so AI generators never repeat recent headlines or angles.
 */
export async function getRecentBlogTitles(limit = 20): Promise<string[]> {
  try {
    const rows = await prisma.blog.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: { title: true },
    });
    return rows.map((r) => r.title).filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * Builds deterministic, crisp, text-free widescreen SVG editorial artwork for any article/slug.
 * Used both as Tier 4 cover fallback AND by GET /api/media/banner/[slug].
 */
export function buildThemedSvgMarkup(
  seedTitle: string,
  category = 'Networking & Trust',
  deterministic = false
): string {
  let hash = 0;
  const seedStr = deterministic
    ? `${seedTitle}|${category}`
    : `${seedTitle}|${category}|${Date.now().toString().slice(-5)}`;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) >>> 0;
  }

  const palettes = [
    { bg1: '#070c1c', bg2: '#132042', accent1: '#c5a059', accent2: '#f3d27a', glow: '#1e3a8a' },
    { bg1: '#08141c', bg2: '#0f2d3a', accent1: '#d4af37', accent2: '#34d399', glow: '#0f766e' },
    { bg1: '#120d1d', bg2: '#23183b', accent1: '#c5a059', accent2: '#a78bfa', glow: '#4c1d95' },
    { bg1: '#140f0c', bg2: '#2b1e16', accent1: '#e0b35a', accent2: '#f59e0b', glow: '#78350f' },
    { bg1: '#09111f', bg2: '#162744', accent1: '#c5a059', accent2: '#38bdf8', glow: '#0369a1' },
  ];

  const pal = palettes[hash % palettes.length];
  const cx1 = 220 + (hash % 360);
  const cy1 = 180 + ((hash >> 3) % 280);
  const cx2 = 820 + ((hash >> 5) % 300);
  const cy2 = 220 + ((hash >> 7) % 320);
  const rMain = 180 + (hash % 110);
  const rOuter = rMain + 85;
  const angle = (hash % 35) - 17;

  const gridLines: string[] = [];
  for (let x = 80; x < 1280; x += 80) {
    gridLines.push(
      `<line x1="${x}" y1="0" x2="${x}" y2="720" stroke="${pal.accent1}" stroke-opacity="0.06" stroke-width="1"/>`
    );
  }
  for (let y = 80; y < 720; y += 80) {
    gridLines.push(
      `<line x1="0" y1="${y}" x2="1280" y2="${y}" stroke="${pal.accent1}" stroke-opacity="0.06" stroke-width="1"/>`
    );
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${pal.bg1}"/>
      <stop offset="55%" stop-color="${pal.bg2}"/>
      <stop offset="100%" stop-color="${pal.bg1}"/>
    </linearGradient>
    <radialGradient id="orb1" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${pal.accent1}" stop-opacity="0.34"/>
      <stop offset="60%" stop-color="${pal.glow}" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="${pal.bg1}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="orb2" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${pal.accent2}" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="${pal.bg1}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="goldLine" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${pal.accent1}" stop-opacity="0"/>
      <stop offset="50%" stop-color="${pal.accent2}" stop-opacity="0.85"/>
      <stop offset="100%" stop-color="${pal.accent1}" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#bg)"/>
  ${gridLines.join('\n  ')}
  <circle cx="${cx1}" cy="${cy1}" r="420" fill="url(#orb1)"/>
  <circle cx="${cx2}" cy="${cy2}" r="360" fill="url(#orb2)"/>
  <g transform="rotate(${angle} 640 360)">
    <circle cx="${cx2}" cy="${cy2}" r="${rMain}" fill="none" stroke="${pal.accent1}" stroke-opacity="0.45" stroke-width="1.8"/>
    <circle cx="${cx2}" cy="${cy2}" r="${rOuter}" fill="none" stroke="${pal.accent2}" stroke-opacity="0.22" stroke-width="1.2" stroke-dasharray="10 12"/>
    <circle cx="${cx1}" cy="${cy1}" r="${Math.round(rMain * 0.72)}" fill="none" stroke="${pal.accent1}" stroke-opacity="0.28" stroke-width="1.4"/>
    <path d="M -80 ${cy1 + 140} Q 420 ${cy1 - 120}, 860 ${cy2 + 60} T 1360 ${cy2 - 90}" fill="none" stroke="url(#goldLine)" stroke-width="2.5"/>
    <path d="M -80 ${cy1 + 185} Q 460 ${cy1 - 65}, 900 ${cy2 + 115} T 1360 ${cy2 - 35}" fill="none" stroke="${pal.accent1}" stroke-opacity="0.25" stroke-width="1.2"/>
    <polygon points="${cx2},${cy2 - 75} ${cx2 + 65},${cy2 + 38} ${cx2 - 65},${cy2 + 38}" fill="${pal.accent1}" fill-opacity="0.09" stroke="${pal.accent2}" stroke-opacity="0.45" stroke-width="1.5"/>
    <rect x="${cx1 - 95}" y="${cy1 - 95}" width="190" height="190" rx="22" fill="${pal.accent1}" fill-opacity="0.06" stroke="${pal.accent1}" stroke-opacity="0.32" stroke-width="1.4" transform="rotate(24 ${cx1} ${cy1})"/>
    <circle cx="${cx2}" cy="${cy2}" r="7" fill="${pal.accent2}"/>
    <circle cx="${cx1}" cy="${cy1}" r="5" fill="${pal.accent1}"/>
  </g>
</svg>`;
}

/**
 * Tier 4 Custom-Themed SVG Graphic Banner Fallback:
 * Generates a bespoke, text-free, watermark-free widescreen architectural graphic banner
 * uniquely seeded from the article's title and category, and persists it permanently in MariaDB.
 */
export async function generateThemedSvgBanner(
  title: string,
  category = 'Networking & Trust'
): Promise<{ imageUrl: string; modelUsed: string; caption: string; usedFallback: boolean }> {
  const svg = buildThemedSvgMarkup(title, category, false);

  const saved = await persistMediaAsset(
    Buffer.from(svg, 'utf8'),
    'image/svg+xml',
    'ai-banner'
  );

  return {
    imageUrl: saved.url,
    modelUsed: 'custom-svg-banner',
    caption: 'Created a custom-themed widescreen editorial graphic banner saved permanently to the database.',
    usedFallback: true,
  };
}

/**
 * 4-Tier Bulletproof Cover Artwork Generator:
 * Tier 1: Primary AI -> Backup AI native image generation (OpenAI / Gemini)
 * Tier 2: Flux AI (Pollinations)
 * Tier 3: Openverse topic commercial photography
 * Tier 4: Bespoke custom-themed SVG graphic banner (100% guaranteed to never fail or show broken images!)
 */
export async function generateCoverImageWithFailover(params: {
  prompt: string;
  title: string;
  category?: string;
  aspectRatio?: '16:9' | '1:1' | '4:3' | '9:16';
}): Promise<{
  imageUrl: string;
  modelUsed: string;
  caption?: string;
  usedFallback: boolean;
}> {
  const { prompt, title, category = 'Networking & Trust', aspectRatio = '16:9' } = params;
  const fullConfig = await getFullAiConfig();

  // Tier 1: Try configured providers in order (Primary -> Backup)
  for (const cfg of fullConfig.orderedProviders) {
    try {
      const res = await generateAiImage({
        provider: cfg.provider,
        apiKey: cfg.apiKey,
        imageModel: cfg.imageModel,
        customBaseUrl: cfg.customBaseUrl,
        prompt,
        aspectRatio,
      });
      // If native provider succeeded (usedFallback === false), return immediately!
      if (!res.usedFallback) {
        return {
          imageUrl: res.imageUrl,
          modelUsed: res.modelUsed,
          caption: res.caption,
          usedFallback: false,
        };
      }
      // If this was the LAST configured provider and fallback (Flux/Openverse) succeeded, return it
      if (cfg === fullConfig.orderedProviders[fullConfig.orderedProviders.length - 1]) {
        return {
          imageUrl: res.imageUrl,
          modelUsed: res.modelUsed,
          caption: res.caption,
          usedFallback: true,
        };
      }
      // Otherwise try next backup provider's native image model before settling for free fallback
    } catch {
      // Continue to backup provider or fallbacks
    }
  }

  // Tier 2 & 3 (when no keys configured or all providers threw)
  try {
    const freeFallback = await generateFallbackTopicImage(prompt, aspectRatio);
    return freeFallback;
  } catch {
    // Tier 4: Custom-themed SVG banner (guaranteed success)
    return generateThemedSvgBanner(title, category);
  }
}

/**
 * Built-in Safety Editorial Writer:
 * Produces a clean, structured, topic-tailored GBN Circle article even when zero AI API keys
 * are configured or all upstream APIs are out of quota.
 */
function buildBuiltInEditorialDraft(params: {
  subject: string;
  instructions?: string;
  category?: string;
  authorName?: string;
}): GeneratedBlogDraft & { tags: string[] } {
  const subject = extractRealSubject(params.subject);
  const category =
    params.category && params.category !== 'Auto' && BLOG_CATEGORIES.includes(params.category)
      ? params.category
      : detectCategoryFromText(subject);
  const authorName = params.authorName?.trim() || 'GBN Executive Board';
  const angleNote = params.instructions?.trim()
    ? ` With particular attention to ${sanitizeHumanProse(params.instructions, false)}, senior operators are rethinking traditional assumptions.`
    : '';

  const title =
    subject.length >= 42
      ? subject.slice(0, 92)
      : `${subject}: Strategic Insights for Modern Global Leaders`;

  const excerpt = `A practical executive perspective on ${subject.toLowerCase()}, examining how vetted peer networks and disciplined leadership frameworks turn complexity into measurable cross-border advantage.`;

  const paragraphs = [
    `Across global commercial corridors connecting India, the UAE, Europe, and the Caucasus, business leaders are revisiting how they approach ${subject.toLowerCase()}. Rapid regulatory shifts, tighter capital discipline, and evolving customer expectations mean that informal guesswork no longer sustains competitive momentum.${angleNote}`,
    `Why Strategic Discipline Matters Now`,
    `High-growth enterprises rarely stall from a lack of ambition; they stall when execution outpaces trusted local intelligence. Decision-makers who pair operational clarity with verified peer counsel consistently compress market-entry timelines, prevent costly compliance missteps, and identify durable commercial partners far earlier than peers working in isolation.`,
    `Building High-Trust Execution Frameworks`,
    `In GBN Circle boardroom conversations, founders emphasize three operational habits around ${subject.toLowerCase()}: aligning leadership teams around transparent milestones, vetting regional counterparties through trusted personal references rather than cold outreach, and structuring flexible agreements that hold steady across market cycles.`,
    `Practical Next Steps for Founders and CXOs`,
    `Begin by auditing where your organization currently relies on transactional vendors instead of long-term strategic allies. Document the two highest-leverage decisions your leadership team must make over the next two quarters regarding ${subject.toLowerCase()}, then pressure-test those assumptions inside a curated peer mastermind before committing capital.`,
    `Enduring enterprises are built on relationship equity as much as operational efficiency. Organizations that treat ${subject.toLowerCase()} as a long-term institutional capability rather than a one-off tactic consistently command stronger margins, resilient partnerships, and lasting market authority.`,
  ];

  const content = paragraphs.join('\n\n');
  const takeaways = [
    `Approach ${subject.toLowerCase()} as a repeatable leadership framework rather than a short-term reaction to market headlines.`,
    `Peer-vetted intelligence dramatically lowers execution risk when entering new markets or structuring joint ventures.`,
    `Pair clear quarterly milestones with high-trust strategic partnerships to build compounding commercial resilience.`,
  ];

  return {
    title: cleanHeadline(title),
    slug: generateSlug(title),
    excerpt: sanitizeHumanProse(excerpt, false),
    content: sanitizeHumanProse(content, true),
    takeaways: takeaways.map((t) => sanitizeHumanProse(t, false)),
    tags: deriveTags(title, category),
    category,
    readTime: estimateReadTime(content),
    authorName,
    authorRole: 'Global Business Network Leadership',
    imagePrompt: `Cinematic wide editorial photograph illustrating ${subject} in the context of ${category}, authentic global commercial architecture and golden twilight atmosphere, ultra-sharp, full-bleed, no text, no watermarks`,
  };
}

function detectCategoryFromText(text: string): string {
  const lower = text.toLowerCase();
  if (/trade|export|import|logistics|supply|customs|corridor|shipping/.test(lower)) {
    return 'Cross-Border Trade';
  }
  if (/georgia|dubai|uae|europe|global|international|expansion|market entry/.test(lower)) {
    return 'Global Expansion';
  }
  if (/capital|invest|wealth|family office|fund|finance|equity|valuation/.test(lower)) {
    return 'Capital & Investment';
  }
  if (/partner|joint venture|alliance|mergers|collaboration/.test(lower)) {
    return 'Strategic Partnerships';
  }
  if (/ai|tech|digital|innovation|automation|software|future/.test(lower)) {
    return 'Innovation';
  }
  if (/scale|scaling|founder|ceo|cxo|governance|leadership|board/.test(lower)) {
    return 'Leadership & Scaling';
  }
  return 'Networking & Trust';
}

/**
 * Unified 1-Click & Scheduled Full Editorial Article Pipeline:
 * 1. Subject Extraction (strips casual filler like "Write a blog about...")
 * 2. Duplicate Prevention (checks last 20 articles in MariaDB)
 * 3. Dual AI Failover (Primary -> Backup -> Built-in Editorial Writer, NEVER crashes!)
 * 4. Human-Style Cleanup Filter (strips **bold**, backticks, ## hashes)
 * 5. SEO Slug (-2/-3 dedup) + Tags + Read Time
 * 6. 4-Tier Cover Artwork (Native AI -> Flux -> Openverse -> Custom SVG Banner)
 */
export async function generateFullEditorialArticle(params: {
  topic: string;
  instructions?: string;
  category?: string;
  authorName?: string;
  generateImage?: boolean;
  history?: ChatHistoryTurn[];
  latestBlogDraft?: GeneratedBlogDraft | null;
}): Promise<EditorialBlogResult> {
  const subject = extractRealSubject(params.topic);
  const recentTitles = await getRecentBlogTitles(20);
  const fullConfig = await getFullAiConfig();

  const composedPrompt = params.instructions?.trim()
    ? `Subject: ${subject}\nAdditional editorial instructions: ${params.instructions.trim()}`
    : `Subject: ${subject}`;

  let rawDraft: GeneratedBlogDraft | null = null;
  let assistantReply = '';
  let providerUsed = 'built-in';
  let modelUsed = 'gbn-editorial-fallback';
  let usedFallbackWriter = false;

  // Dual AI Failover Loop: Primary -> Backup
  for (const cfg of fullConfig.orderedProviders) {
    try {
      const res = await generateTextOrBlog({
        provider: cfg.provider,
        apiKey: cfg.apiKey,
        textModel: cfg.textModel,
        customBaseUrl: cfg.customBaseUrl,
        mode: 'blog',
        prompt: composedPrompt,
        history: params.history || [],
        latestBlogDraft: params.latestBlogDraft || null,
        preferredCategory: params.category,
        preferredAuthor: params.authorName,
        recentTitles,
      });

      if (res.blog) {
        rawDraft = res.blog;
        assistantReply = sanitizeHumanProse(res.assistantReply, true);
        providerUsed = cfg.provider;
        modelUsed = res.modelUsed;
        break;
      }
    } catch (err) {
      console.warn(
        `AI provider "${cfg.provider}" failed, failing over to next provider:`,
        err instanceof Error ? err.message.slice(0, 140) : err
      );
    }
  }

  // Built-in Safety Writer Fallback (never crashes even with zero API keys!)
  if (!rawDraft) {
    rawDraft = buildBuiltInEditorialDraft({
      subject,
      instructions: params.instructions,
      category: params.category,
      authorName: params.authorName,
    });
    assistantReply = `Prepared a structured executive article on "${rawDraft.title}" using GBN Circle's built-in editorial fallback writer.`;
    usedFallbackWriter = true;
  }

  // Human-Style Cleanup Filter + SEO Metadata
  const cleanTitle = cleanHeadline(rawDraft.title || subject);
  const cleanExcerpt = sanitizeHumanProse(rawDraft.excerpt, false);
  const cleanContent = sanitizeHumanProse(rawDraft.content, true);
  const cleanTakeaways = (rawDraft.takeaways || [])
    .map((t) => sanitizeHumanProse(t, false).replace(/^[•\-*]\s*/, '').trim())
    .filter(Boolean);
  const category =
    params.category && params.category !== 'Auto'
      ? params.category
      : rawDraft.category || detectCategoryFromText(cleanTitle);
  const tags = deriveTags(cleanTitle, category, rawDraft.tags);
  const uniqueSlug = await generateUniqueBlogSlug(rawDraft.slug || cleanTitle);
  const readTime = estimateReadTime(cleanContent);

  const imagePrompt =
    rawDraft.imagePrompt ||
    `Cinematic editorial photography representing "${cleanTitle}" (${category}): ${cleanExcerpt.slice(0, 130)}, authentic real-world scene, dramatic natural lighting, full-bleed, no text, no watermarks`;

  let imageUrl = '';
  let imageModelUsed = 'none';
  let usedImageFallback = false;

  if (params.generateImage !== false) {
    const imgRes = await generateCoverImageWithFailover({
      prompt: imagePrompt,
      title: cleanTitle,
      category,
      aspectRatio: '16:9',
    });
    imageUrl = imgRes.imageUrl;
    imageModelUsed = imgRes.modelUsed;
    usedImageFallback = imgRes.usedFallback;
  }

  return {
    draft: {
      title: cleanTitle,
      slug: uniqueSlug,
      excerpt: cleanExcerpt,
      content: cleanContent,
      takeaways: cleanTakeaways,
      tags,
      category,
      readTime,
      authorName: rawDraft.authorName || params.authorName || 'GBN Executive Board',
      authorRole: rawDraft.authorRole || 'Global Business Network Leadership',
      imagePrompt,
      image: imageUrl,
    },
    assistantReply,
    providerUsed,
    modelUsed,
    imageModelUsed,
    usedFallbackWriter,
    usedImageFallback,
    recentCheckedCount: recentTitles.length,
  };
}

/**
 * Generates 6 common real-world Q&As (each with a Short Answer + Detailed Answer)
 * using Primary AI -> Backup AI -> Built-in Q&A Generator (never crashes).
 */
export async function generateQaQuestionsForSubject(subjectRaw: string): Promise<{
  subject: string;
  questions: QaQuestionItem[];
  providerUsed: string;
  modelUsed: string;
}> {
  const subject = extractRealSubject(subjectRaw);
  const fullConfig = await getFullAiConfig();

  const systemInstruction = `You are the Senior Executive Advisor & Content Strategist for GBN Circle (Global Business Network).
Given a business or customer subject, generate EXACTLY 6 high-intent, real-world questions that founders, business owners, and decision-makers actually search for or ask.
For EACH question, provide:
- "question": Clear, natural real-world question
- "shortAnswer": A crisp 1-2 sentence direct executive answer (plain text, NO markdown stars or backticks)
- "detailedAnswer": A substantive 1-2 paragraph deeper explanation with practical business guidance (plain text, NO markdown stars, NO hashes, NO backticks)

Return ONLY valid JSON matching:
{
  "questions": [
    {
      "question": "...",
      "shortAnswer": "...",
      "detailedAnswer": "..."
    }
  ]
}`;

  const userPrompt = `Generate 6 real-world questions with short and detailed answers on the subject: "${subject}".`;

  for (const cfg of fullConfig.orderedProviders) {
    try {
      const res = await invokeProviderCompletion({
        provider: cfg.provider,
        apiKey: cfg.apiKey,
        textModel: cfg.textModel,
        customBaseUrl: cfg.customBaseUrl,
        systemInstruction,
        userPrompt,
        expectJson: true,
      });

      const list = Array.isArray(res.parsedJson?.questions)
        ? (res.parsedJson!.questions as Array<Record<string, unknown>>)
        : [];

      const cleaned: QaQuestionItem[] = list
        .slice(0, 6)
        .map((item, idx) => ({
          id: `qa-${Date.now()}-${idx + 1}`,
          question: sanitizeHumanProse(String(item.question || ''), false),
          shortAnswer: sanitizeHumanProse(String(item.shortAnswer || ''), false),
          detailedAnswer: sanitizeHumanProse(String(item.detailedAnswer || ''), true),
        }))
        .filter((q) => q.question && q.shortAnswer);

      if (cleaned.length >= 3) {
        return {
          subject,
          questions: cleaned,
          providerUsed: cfg.provider,
          modelUsed: res.modelUsed,
        };
      }
    } catch (err) {
      console.warn(
        `Q&A provider "${cfg.provider}" failed, failing over:`,
        err instanceof Error ? err.message.slice(0, 120) : err
      );
    }
  }

  // Built-in 6-Question Fallback Generator (always works with zero keys!)
  const fallbackQuestions: QaQuestionItem[] = [
    {
      id: `qa-${Date.now()}-1`,
      question: `Why is ${subject.toLowerCase()} becoming a top priority for business leaders right now?`,
      shortAnswer: `${subject} directly impacts operational speed, trusted partner selection, and long-term margin protection in competitive cross-border markets.`,
      detailedAnswer: `Founders and enterprise leaders are placing heightened focus on ${subject.toLowerCase()} because informal ad-hoc approaches no longer scale reliably across jurisdictions. Companies that build disciplined systems around this area gain faster decision cycles and stronger credibility with institutional counterparties.`,
    },
    {
      id: `qa-${Date.now()}-2`,
      question: `What are the most common mistakes companies make when approaching ${subject.toLowerCase()}?`,
      shortAnswer: `The biggest pitfalls are rushing into unvetted relationships, underestimating local regulatory nuances, and treating strategy as a one-time exercise.`,
      detailedAnswer: `Many mid-market enterprises lose months of momentum by relying on generic online directories or unverified intermediaries. A structured vetting process backed by experienced peer leaders eliminates avoidable delays and protects reputational capital.`,
    },
    {
      id: `qa-${Date.now()}-3`,
      question: `How can founders prepare their leadership team before investing in ${subject.toLowerCase()}?`,
      shortAnswer: `Start by defining clear 90-day outcomes, assigning an internal executive owner, and benchmarking your plan with peers who have already executed it.`,
      detailedAnswer: `Clarity on objectives, budget guardrails, and compliance obligations ensures that every external conversation stays focused and productive. Reviewing real-world case studies inside a curated business circle surfaces blind spots well before capital is committed.`,
    },
    {
      id: `qa-${Date.now()}-4`,
      question: `How do high-trust peer networks accelerate results in ${subject.toLowerCase()}?`,
      shortAnswer: `Curated networks replace cold outreach with warm, accountability-backed introductions to verified operators, advisors, and decision-makers.`,
      detailedAnswer: `When introductions happen inside an invitation-only community such as GBN Circle, both sides arrive with established credibility and shared commercial standards. This compresses months of trust-building into a single productive boardroom conversation.`,
    },
    {
      id: `qa-${Date.now()}-5`,
      question: `What metrics should executives track to measure success with ${subject.toLowerCase()}?`,
      shortAnswer: `Track deal cycle velocity, partner retention rate, return on deployed capital, and measurable reduction in operational friction.`,
      detailedAnswer: `Rather than measuring vanity activity volume, experienced leaders evaluate concrete commercial outcomes: qualified bilateral partnerships formed, faster market entry milestones, and sustainable recurring revenue growth over 12 to 24 months.`,
    },
    {
      id: `qa-${Date.now()}-6`,
      question: `What is the smartest first step to take this quarter regarding ${subject.toLowerCase()}?`,
      shortAnswer: `Audit your highest-priority bottleneck, document two specific goals, and engage vetted peers who operate in your target corridor.`,
      detailedAnswer: `Taking a focused, milestone-driven first step prevents over-engineering while generating early proof points. Sharing your goals with trusted advisors and fellow founders creates immediate accountability and unlocks practical regional insights.`,
    },
  ];

  return {
    subject,
    questions: fallbackQuestions,
    providerUsed: 'built-in',
    modelUsed: 'gbn-qa-fallback',
  };
}

/**
 * Compiles a curated, admin-ordered Q&A queue into a polished, publication-ready Guide article
 * with cover artwork, takeaways, SEO tags, and unique slug.
 */
export async function compileQaQueueToBlogDraft(params: {
  subject: string;
  items: Array<{ question: string; shortAnswer: string; detailedAnswer: string }>;
  category?: string;
  generateImage?: boolean;
}): Promise<EditorialBlogResult> {
  const subject = extractRealSubject(params.subject);
  const items = params.items.filter((i) => i.question?.trim());
  const category =
    params.category && params.category !== 'Auto'
      ? params.category
      : detectCategoryFromText(subject);
  const recentTitles = await getRecentBlogTitles(20);
  const fullConfig = await getFullAiConfig();

  const qaBlock = items
    .map(
      (item, idx) =>
        `Q${idx + 1}: ${item.question}\nShort Answer: ${item.shortAnswer}\nDetailed Answer: ${item.detailedAnswer}`
    )
    .join('\n\n');

  let title = `${subject}: Essential Executive Q&A Guide`;
  let excerpt = `Clear, practical answers to the top ${items.length} questions business leaders ask about ${subject.toLowerCase()}, curated by the GBN Circle editorial desk.`;
  let intro = `Decision-makers navigating ${subject.toLowerCase()} consistently raise the same strategic questions. Below is a clear, structured guide distilling practical executive answers you can apply right away.`;
  let conclusion = `Mastering ${subject.toLowerCase()} comes down to disciplined preparation and trusted peer alignment. Use these answers as a working checklist with your leadership team as you evaluate your next strategic move.`;
  let takeaways = items
    .slice(0, 3)
    .map((item) => sanitizeHumanProse(item.shortAnswer, false));
  let tags = deriveTags(title, category);
  let imagePrompt = `Cinematic editorial wide photograph illustrating ${subject} in ${category}, sophisticated global business environment with natural warm light, full-bleed, no text, no watermarks`;
  let providerUsed = 'built-in';
  let modelUsed = 'gbn-qa-compiler';
  let usedFallbackWriter = true;

  // Polish headline, intro, takeaways, tags, and cover prompt via Dual AI if configured
  const systemInstruction = `You are the Senior Editorial Director for GBN Circle. Polish the framing of an executive Q&A guide based on the provided curated Q&A list.
Do NOT repeat any of these recent headlines:
${recentTitles.slice(0, 15).join(' | ')}

Return ONLY valid JSON:
{
  "title": "Fresh compelling executive guide headline (60-90 chars, plain text)",
  "excerpt": "Crisp 2-sentence summary (160-220 chars, plain text)",
  "intro": "1 crisp editorial opening paragraph (plain text, NO markdown)",
  "conclusion": "1 authoritative closing paragraph (plain text, NO markdown)",
  "takeaways": ["Takeaway 1", "Takeaway 2", "Takeaway 3"],
  "tags": ["Tag 1", "Tag 2", "Tag 3", "Tag 4"],
  "imagePrompt": "Vivid 16:9 real-world editorial photography prompt matching this exact subject, no text, no watermarks"
}`;

  for (const cfg of fullConfig.orderedProviders) {
    try {
      const res = await invokeProviderCompletion({
        provider: cfg.provider,
        apiKey: cfg.apiKey,
        textModel: cfg.textModel,
        customBaseUrl: cfg.customBaseUrl,
        systemInstruction,
        userPrompt: `Subject: ${subject}\n\nCurated Q&As:\n${qaBlock}`,
        expectJson: true,
      });
      if (res.parsedJson) {
        if (typeof res.parsedJson.title === 'string' && res.parsedJson.title.trim()) {
          title = cleanHeadline(res.parsedJson.title);
        }
        if (typeof res.parsedJson.excerpt === 'string' && res.parsedJson.excerpt.trim()) {
          excerpt = sanitizeHumanProse(res.parsedJson.excerpt, false);
        }
        if (typeof res.parsedJson.intro === 'string' && res.parsedJson.intro.trim()) {
          intro = sanitizeHumanProse(res.parsedJson.intro, true);
        }
        if (typeof res.parsedJson.conclusion === 'string' && res.parsedJson.conclusion.trim()) {
          conclusion = sanitizeHumanProse(res.parsedJson.conclusion, true);
        }
        if (Array.isArray(res.parsedJson.takeaways) && res.parsedJson.takeaways.length > 0) {
          takeaways = res.parsedJson.takeaways
            .map((t) => sanitizeHumanProse(String(t), false))
            .filter(Boolean);
        }
        if (Array.isArray(res.parsedJson.tags)) {
          tags = deriveTags(
            title,
            category,
            res.parsedJson.tags.map((t) => String(t))
          );
        }
        if (typeof res.parsedJson.imagePrompt === 'string' && res.parsedJson.imagePrompt.trim()) {
          imagePrompt = res.parsedJson.imagePrompt.trim();
        }
        providerUsed = cfg.provider;
        modelUsed = res.modelUsed;
        usedFallbackWriter = false;
        break;
      }
    } catch {
      // Fall through to backup provider or built-in framing
    }
  }

  // Assemble clean, human-formatted Q&A sections + structured FAQPage JSON-LD pairs
  const bodySections: string[] = [intro];
  const faqItems: FaqJsonLdItem[] = [];
  items.forEach((item, idx) => {
    const q = sanitizeHumanProse(item.question, false);
    const shortAns = sanitizeHumanProse(item.shortAnswer, false);
    const detailAns = sanitizeHumanProse(item.detailedAnswer, true);
    bodySections.push(`${idx + 1}. ${q}`);
    bodySections.push(shortAns);
    if (detailAns && detailAns !== shortAns) {
      bodySections.push(detailAns);
    }
    faqItems.push({
      question: q,
      answer: detailAns && detailAns !== shortAns ? `${shortAns} ${detailAns}` : shortAns,
    });
  });
  bodySections.push('Key Executive Perspective');
  bodySections.push(conclusion);

  const cleanContent = sanitizeHumanProse(bodySections.join('\n\n'), true);
  const uniqueSlug = await generateUniqueBlogSlug(title);
  const readTime = estimateReadTime(cleanContent);

  let imageUrl = '';
  let imageModelUsed = 'none';
  let usedImageFallback = false;

  if (params.generateImage !== false) {
    const imgRes = await generateCoverImageWithFailover({
      prompt: imagePrompt,
      title,
      category,
      aspectRatio: '16:9',
    });
    imageUrl = imgRes.imageUrl;
    imageModelUsed = imgRes.modelUsed;
    usedImageFallback = imgRes.usedFallback;
  }

  return {
    draft: {
      title,
      slug: uniqueSlug,
      excerpt,
      content: cleanContent,
      takeaways,
      tags,
      faqItems,
      category,
      readTime,
      authorName: 'GBN Executive Board',
      authorRole: 'Global Business Network Leadership',
      imagePrompt,
      image: imageUrl,
    },
    assistantReply: `Compiled ${items.length} curated Q&As into the guide "${title}".`,
    providerUsed,
    modelUsed,
    imageModelUsed,
    usedFallbackWriter,
    usedImageFallback,
    recentCheckedCount: recentTitles.length,
  };
}
