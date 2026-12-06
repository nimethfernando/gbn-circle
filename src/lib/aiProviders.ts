import fs from 'fs/promises';
import path from 'path';

export type AiProviderType = 'gemini' | 'openai' | 'custom';
export type AiChatMode = 'blog' | 'image' | 'chat';

export interface GeneratedBlogDraft {
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  takeaways: string[];
  category: string;
  readTime: string;
  authorName: string;
  authorRole: string;
  imagePrompt?: string;
  image?: string;
}

export interface ChatHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
  mode?: string;
  generatedBlog?: GeneratedBlogDraft | null;
}

export interface ProviderValidationResult {
  valid: boolean;
  error?: string;
  warning?: string;
  textModels: string[];
  imageModels: string[];
  recommendedTextModel: string;
  recommendedImageModel: string;
}

export const BLOG_CATEGORIES = [
  'Networking & Trust',
  'Global Expansion',
  'Cross-Border Trade',
  'Leadership & Scaling',
  'Capital & Investment',
  'Leadership',
  'Innovation',
  'Strategic Partnerships',
];

export const DEFAULT_MODELS: Record<
  AiProviderType,
  { text: string[]; image: string[]; defaultText: string; defaultImage: string }
> = {
  gemini: {
    text: [
      'gemini-3.5-flash-lite',
      'gemini-3-flash-preview',
      'gemini-3-pro-preview',
      'gemini-2.5-flash',
      'gemini-2.5-pro',
    ],
    image: [
      'gemini-3.1-flash-image',
      'gemini-3-pro-image',
      'gemini-3.1-flash-lite-image',
      'imagen-4.0-generate-001',
      'gemini-2.5-flash-image',
      'imagen-3.0-generate-002',
    ],
    defaultText: 'gemini-3.5-flash-lite',
    defaultImage: 'gemini-3.1-flash-image',
  },
  openai: {
    text: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1'],
    image: ['gpt-image-1', 'dall-e-3'],
    defaultText: 'gpt-4o-mini',
    defaultImage: 'gpt-image-1',
  },
  custom: {
    text: ['google/gemini-2.5-flash', 'openai/gpt-4o-mini'],
    image: ['dall-e-3'],
    defaultText: 'google/gemini-2.5-flash',
    defaultImage: 'dall-e-3',
  },
};

export function generateSlug(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normalizeBaseUrl(url?: string | null): string {
  const clean = (url || '').trim().replace(/\/+$/, '');
  return clean || 'https://api.openai.com/v1';
}

interface GeminiModelEntry {
  name?: string;
  supportedGenerationMethods?: string[];
}

/**
 * Fetches live model list from Gemini API for a given key.
 */
async function fetchGeminiModels(apiKey: string): Promise<{
  ok: boolean;
  status: number;
  error?: string;
  textModels: string[];
  imageModels: string[];
}> {
  try {
    const res = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100',
      {
        method: 'GET',
        headers: {
          'x-goog-api-key': apiKey,
        },
        signal: AbortSignal.timeout(15000),
      }
    );

    const json = (await res.json().catch(() => ({}))) as {
      models?: GeminiModelEntry[];
      error?: { message?: string };
    };

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error:
          json?.error?.message ||
          `Gemini API rejected the key (HTTP ${res.status}). Please verify your API key from Google AI Studio.`,
        textModels: [],
        imageModels: [],
      };
    }

    const models = Array.isArray(json.models) ? json.models : [];
    const textModels: string[] = [];
    const imageModels: string[] = [];

    for (const m of models) {
      const rawName = (m.name || '').replace(/^models\//, '');
      if (!rawName) continue;
      const methods = m.supportedGenerationMethods || [];
      const lower = rawName.toLowerCase();

      if (lower.includes('imagen') || lower.includes('image')) {
        if (
          methods.includes('generateContent') ||
          methods.includes('predict') ||
          lower.includes('imagen')
        ) {
          imageModels.push(rawName);
        }
      } else if (
        methods.includes('generateContent') &&
        lower.includes('gemini') &&
        !lower.includes('embedding') &&
        !lower.includes('tts') &&
        !lower.includes('audio') &&
        !lower.includes('robotics') &&
        !lower.includes('veo') &&
        !lower.includes('lyria') &&
        !lower.includes('computer-use') &&
        !lower.includes('deep-research')
      ) {
        textModels.push(rawName);
      }
    }

    // Score Gemini models dynamically so newest active versions (3.5+, 3.x, 4.x) always rank above deprecated 2.x models
    const extractVersionScore = (name: string): number => {
      const m = name.match(/(?:gemini|imagen)-(\d+)(?:\.(\d+))?/i);
      if (!m) return 0;
      return parseInt(m[1], 10) * 100 + parseInt(m[2] || '0', 10);
    };

    const scoreTextModel = (name: string): number => {
      const lower = name.toLowerCase();
      let score = extractVersionScore(lower) * 10;
      // Prefer general-purpose flash / flash-lite / pro models
      if (lower.includes('flash') && !lower.includes('lite')) score += 40;
      else if (lower.includes('flash-lite')) score += 35;
      else if (lower.includes('pro')) score += 30;
      // Slightly prefer GA / non-dated aliases over dated snapshots or experimental tags
      if (!/\d{3,4}$/.test(lower) && !lower.includes('-exp')) score += 10;
      if (lower.includes('thinking') || lower.includes('exp')) score -= 15;
      return score;
    };

    const scoreImageModel = (name: string): number => {
      const lower = name.toLowerCase();
      let score = extractVersionScore(lower) * 10;
      if (lower.startsWith('gemini-') && lower.includes('image')) score += 50;
      if (lower.includes('flash-image') && !lower.includes('lite')) score += 20;
      else if (lower.includes('pro-image')) score += 15;
      else if (lower.startsWith('imagen-')) score += 10;
      if (!lower.includes('-exp')) score += 5;
      return score;
    };

    textModels.sort((a, b) => scoreTextModel(b) - scoreTextModel(a));
    imageModels.sort((a, b) => scoreImageModel(b) - scoreImageModel(a));

    return {
      ok: true,
      status: 200,
      textModels: textModels.length > 0 ? textModels : DEFAULT_MODELS.gemini.text,
      imageModels: imageModels.length > 0 ? imageModels : DEFAULT_MODELS.gemini.image,
    };
  } catch (err) {
    return {
      ok: false,
      status: 500,
      error:
        err instanceof Error
          ? `Could not connect to Gemini API: ${err.message}`
          : 'Network error contacting Gemini API',
      textModels: [],
      imageModels: [],
    };
  }
}

/**
 * Validates an API key against the chosen AI provider and lists available models.
 */
export async function validateProviderKey(
  provider: AiProviderType,
  apiKey: string,
  customBaseUrl?: string | null
): Promise<ProviderValidationResult> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    return {
      valid: false,
      error: 'API key is required.',
      textModels: [],
      imageModels: [],
      recommendedTextModel: '',
      recommendedImageModel: '',
    };
  }

  if (provider === 'gemini') {
    const result = await fetchGeminiModels(cleanKey);
    if (!result.ok) {
      return {
        valid: false,
        error: result.error,
        textModels: DEFAULT_MODELS.gemini.text,
        imageModels: DEFAULT_MODELS.gemini.image,
        recommendedTextModel: DEFAULT_MODELS.gemini.defaultText,
        recommendedImageModel: DEFAULT_MODELS.gemini.defaultImage,
      };
    }

    return {
      valid: true,
      textModels: result.textModels,
      imageModels: result.imageModels,
      recommendedTextModel: result.textModels[0] || DEFAULT_MODELS.gemini.defaultText,
      recommendedImageModel: result.imageModels[0] || DEFAULT_MODELS.gemini.defaultImage,
    };
  }

  if (provider === 'openai') {
    try {
      const res = await fetch('https://api.openai.com/v1/models', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${cleanKey}`,
        },
        signal: AbortSignal.timeout(15000),
      });

      const json = (await res.json().catch(() => ({}))) as {
        data?: Array<{ id?: string }>;
        error?: { message?: string };
      };

      if (!res.ok) {
        return {
          valid: false,
          error:
            json?.error?.message ||
            `OpenAI rejected the API key (HTTP ${res.status}).`,
          textModels: DEFAULT_MODELS.openai.text,
          imageModels: DEFAULT_MODELS.openai.image,
          recommendedTextModel: DEFAULT_MODELS.openai.defaultText,
          recommendedImageModel: DEFAULT_MODELS.openai.defaultImage,
        };
      }

      const ids = new Set((json.data || []).map((m) => m.id || '').filter(Boolean));
      const textModels = DEFAULT_MODELS.openai.text.filter((m) => ids.has(m));
      const imageModels = DEFAULT_MODELS.openai.image.filter((m) => ids.has(m));

      const finalText = textModels.length > 0 ? textModels : DEFAULT_MODELS.openai.text;
      const finalImage = imageModels.length > 0 ? imageModels : DEFAULT_MODELS.openai.image;

      return {
        valid: true,
        textModels: finalText,
        imageModels: finalImage,
        recommendedTextModel: finalText[0],
        recommendedImageModel: finalImage[0],
      };
    } catch (err) {
      return {
        valid: false,
        error:
          err instanceof Error
            ? `Could not connect to OpenAI API: ${err.message}`
            : 'Network error contacting OpenAI API',
        textModels: DEFAULT_MODELS.openai.text,
        imageModels: DEFAULT_MODELS.openai.image,
        recommendedTextModel: DEFAULT_MODELS.openai.defaultText,
        recommendedImageModel: DEFAULT_MODELS.openai.defaultImage,
      };
    }
  }

  // Custom OpenAI-compatible provider
  const baseUrl = normalizeBaseUrl(customBaseUrl);
  try {
    const res = await fetch(`${baseUrl}/models`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${cleanKey}`,
      },
      signal: AbortSignal.timeout(12000),
    });

    if (res.status === 401 || res.status === 403) {
      return {
        valid: false,
        error: `Custom AI endpoint rejected the API key (HTTP ${res.status}).`,
        textModels: DEFAULT_MODELS.custom.text,
        imageModels: DEFAULT_MODELS.custom.image,
        recommendedTextModel: DEFAULT_MODELS.custom.defaultText,
        recommendedImageModel: DEFAULT_MODELS.custom.defaultImage,
      };
    }

    if (res.ok) {
      const json = (await res.json().catch(() => ({}))) as {
        data?: Array<{ id?: string }>;
      };
      const discovered = (json.data || [])
        .map((m) => m.id || '')
        .filter(Boolean)
        .slice(0, 30);
      return {
        valid: true,
        textModels: discovered.length > 0 ? discovered : DEFAULT_MODELS.custom.text,
        imageModels: DEFAULT_MODELS.custom.image,
        recommendedTextModel: discovered[0] || DEFAULT_MODELS.custom.defaultText,
        recommendedImageModel: DEFAULT_MODELS.custom.defaultImage,
      };
    }

    return {
      valid: true,
      warning: 'Endpoint saved (provider does not expose /models discovery).',
      textModels: DEFAULT_MODELS.custom.text,
      imageModels: DEFAULT_MODELS.custom.image,
      recommendedTextModel: DEFAULT_MODELS.custom.defaultText,
      recommendedImageModel: DEFAULT_MODELS.custom.defaultImage,
    };
  } catch (err) {
    return {
      valid: false,
      error:
        err instanceof Error
          ? `Could not reach custom endpoint ${baseUrl}: ${err.message}`
          : 'Could not reach custom endpoint',
      textModels: DEFAULT_MODELS.custom.text,
      imageModels: DEFAULT_MODELS.custom.image,
      recommendedTextModel: DEFAULT_MODELS.custom.defaultText,
      recommendedImageModel: DEFAULT_MODELS.custom.defaultImage,
    };
  }
}

function buildBlogSystemInstruction(
  preferredCategory?: string,
  preferredAuthor?: string
): string {
  return `You are the Senior Editorial Director & Executive Ghostwriter for GBN Circle (Global Business Network) — an invitation-only global circle of founders, MDs, enterprise CXOs, and cross-border business leaders connecting India, the UAE, Georgia/Caucasus, and global trade hubs.

Your task is to generate or refine publication-ready executive blog articles for the GBN Circle Blog Page (/blogs).

STRICT OUTPUT FORMAT:
You MUST return ONLY a valid JSON object matching this exact structure:
{
  "assistantReply": "A brief, warm 1-2 sentence summary telling the admin what you wrote or updated, plus a suggestion for any next edit or cover image.",
  "blog": {
    "title": "Compelling executive article headline (60-100 chars)",
    "slug": "url-friendly-kebab-case-slug",
    "excerpt": "Crisp 2-sentence executive summary for the blog card (160-240 chars)",
    "content": "Full editorial article body of 5 to 7 rich, substantive paragraphs separated by double newlines (\\n\\n). Write in clean, authoritative executive prose WITHOUT markdown symbols like **, ##, or bullet hyphens inside content.",
    "takeaways": [
      "Sharp executive takeaway #1 (1-2 sentences)",
      "Sharp executive takeaway #2 (1-2 sentences)",
      "Sharp executive takeaway #3 (1-2 sentences)"
    ],
    "category": "Choose ONE from: ${BLOG_CATEGORIES.join(', ')}${preferredCategory ? ` (Admin requested: ${preferredCategory})` : ''}",
    "readTime": "e.g. 6 min read",
    "authorName": "${preferredAuthor || 'GBN Executive Board'}",
    "authorRole": "Global Business Network Leadership",
    "imagePrompt": "A vivid, cinematic, ultra-clean luxury editorial photography prompt (16:9 composition, warm gold and deep navy architectural lighting, NO text or watermarks in the image) matching this exact article theme."
  }
}

RULES:
- Maintain GBN Circle's elevated, authoritative, non-salesy tone focused on high-trust peer networks, cross-border commerce, leadership wisdom, and strategic partnerships.
- If the admin asks to revise, shorten, expand, or change a previously generated blog draft in the conversation, preserve the parts they liked and apply their requested changes cleanly to the full JSON blog object.
- Never wrap output in extra prose outside the JSON object.`;
}

function buildChatSystemInstruction(): string {
  return `You are the GBN Circle Executive AI Strategist — helping the GBN Circle administrator brainstorm high-impact blog topics, article outlines, executive headlines, SEO angles, and editorial visuals for the Global Business Network (GBN Circle) website.

Be concise, strategic, and actionable. Format your replies clearly. Whenever the admin wants a full publishable article, remind them they can switch to "Generate Blog" mode (or ask directly) to produce a one-click publishable draft.`;
}

function parseJsonResponse(rawText: string): Record<string, unknown> | null {
  const trimmed = rawText.trim();
  const candidates: string[] = [trimmed];

  // Strip ```json ... ``` fences if present
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    candidates.push(fenceMatch[1].trim());
  }

  // Extract outermost {...}
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object') {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

function normalizeBlogDraft(
  rawBlog: Record<string, unknown>,
  fallbackPrompt: string,
  preferredCategory?: string,
  preferredAuthor?: string
): GeneratedBlogDraft {
  const title =
    typeof rawBlog.title === 'string' && rawBlog.title.trim()
      ? rawBlog.title.trim()
      : `Executive Perspective: ${fallbackPrompt.slice(0, 65)}`;

  const slug =
    typeof rawBlog.slug === 'string' && rawBlog.slug.trim()
      ? generateSlug(rawBlog.slug)
      : generateSlug(title) || `gbn-article-${Date.now()}`;

  const excerpt =
    typeof rawBlog.excerpt === 'string' && rawBlog.excerpt.trim()
      ? rawBlog.excerpt.trim()
      : 'Strategic insights and executive perspectives curated for GBN Circle leaders.';

  let content = '';
  if (Array.isArray(rawBlog.content)) {
    content = rawBlog.content.map((p) => String(p).trim()).filter(Boolean).join('\n\n');
  } else if (typeof rawBlog.content === 'string') {
    content = rawBlog.content.trim();
  }

  let takeaways: string[] = [];
  if (Array.isArray(rawBlog.takeaways)) {
    takeaways = rawBlog.takeaways.map((t) => String(t).trim()).filter(Boolean);
  } else if (typeof rawBlog.takeaways === 'string') {
    takeaways = rawBlog.takeaways
      .split('\n')
      .map((t) => t.replace(/^[-•*]\s*/, '').trim())
      .filter(Boolean);
  }
  if (takeaways.length === 0) {
    takeaways = [
      'Curated peer trust accelerates high-stakes business partnerships.',
      'Strategic cross-border alignment unlocks resilient growth corridors.',
    ];
  }

  const rawCategory =
    typeof rawBlog.category === 'string' ? rawBlog.category.trim() : '';
  const category =
    preferredCategory && preferredCategory !== 'Auto'
      ? preferredCategory
      : BLOG_CATEGORIES.includes(rawCategory)
        ? rawCategory
        : 'Networking & Trust';

  const wordCount = content.split(/\s+/).filter(Boolean).length;
  const computedReadTime = `${Math.max(3, Math.ceil(wordCount / 180))} min read`;
  const readTime =
    typeof rawBlog.readTime === 'string' && rawBlog.readTime.trim()
      ? rawBlog.readTime.trim()
      : computedReadTime;

  const authorName =
    preferredAuthor?.trim() ||
    (typeof rawBlog.authorName === 'string' && rawBlog.authorName.trim()
      ? rawBlog.authorName.trim()
      : 'GBN Executive Board');

  const authorRole =
    typeof rawBlog.authorRole === 'string' && rawBlog.authorRole.trim()
      ? rawBlog.authorRole.trim()
      : 'Global Business Network Leadership';

  const imagePrompt =
    typeof rawBlog.imagePrompt === 'string' && rawBlog.imagePrompt.trim()
      ? rawBlog.imagePrompt.trim()
      : `Luxury executive editorial photography illustrating "${title}", modern architectural boardroom with warm gold accents and deep navy twilight lighting, photorealistic, high resolution, no text or watermarks`;

  return {
    title,
    slug,
    excerpt,
    content,
    takeaways,
    category,
    readTime,
    authorName,
    authorRole,
    imagePrompt,
  };
}

/**
 * Generates either a structured Blog Draft or a conversational Chat reply using the configured AI provider.
 */
export async function generateTextOrBlog(params: {
  provider: AiProviderType;
  apiKey: string;
  textModel: string;
  customBaseUrl?: string | null;
  mode: 'blog' | 'chat';
  prompt: string;
  history: ChatHistoryTurn[];
  latestBlogDraft?: GeneratedBlogDraft | null;
  preferredCategory?: string;
  preferredAuthor?: string;
}): Promise<{
  assistantReply: string;
  blog: GeneratedBlogDraft | null;
  modelUsed: string;
}> {
  const {
    provider,
    apiKey,
    textModel,
    customBaseUrl,
    mode,
    prompt,
    history,
    latestBlogDraft,
    preferredCategory,
    preferredAuthor,
  } = params;

  const systemInstruction =
    mode === 'blog'
      ? buildBlogSystemInstruction(preferredCategory, preferredAuthor)
      : buildChatSystemInstruction();

  // Build compact history (last 10 turns)
  const recentHistory = history.slice(-10).map((turn) => {
    let text = turn.content;
    if (turn.role === 'assistant' && turn.generatedBlog) {
      text += `\n\n[Previous Blog Draft Title: "${turn.generatedBlog.title}" | Category: ${turn.generatedBlog.category}]`;
    }
    return { role: turn.role, text };
  });

  // Include full latest blog draft context when refining in blog mode
  let finalUserPrompt = prompt;
  if (mode === 'blog' && latestBlogDraft) {
    finalUserPrompt = `Current blog draft in this session (use this as baseline if I am asking for edits/refinements, or replace it completely if I am asking for a brand new topic):
${JSON.stringify(
  {
    title: latestBlogDraft.title,
    category: latestBlogDraft.category,
    excerpt: latestBlogDraft.excerpt,
    takeaways: latestBlogDraft.takeaways,
    content: latestBlogDraft.content,
  },
  null,
  2
)}

Admin Request:
${prompt}`;
  }

  let rawText = '';
  let modelUsed = textModel;

  if (provider === 'gemini') {
    const geminiContents = [
      ...recentHistory.map((h) => ({
        role: h.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: h.text }],
      })),
      {
        role: 'user',
        parts: [{ text: finalUserPrompt }],
      },
    ];

    const callGemini = async (modelId: string) => {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        modelId
      )}:generateContent`;

      const body: Record<string, unknown> = {
        systemInstruction: {
          parts: [{ text: systemInstruction }],
        },
        contents: geminiContents,
        generationConfig: {
          temperature: mode === 'blog' ? 0.7 : 0.75,
          ...(mode === 'blog' ? { responseMimeType: 'application/json' } : {}),
        },
      };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(90000),
      });

      const json = (await res.json().catch(() => ({}))) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
        error?: { message?: string };
      };

      return { ok: res.ok, status: res.status, json };
    };

    const extractSuggestedModel = (errMsg?: string): string | null => {
      if (!errMsg) return null;
      const m = errMsg.match(/use\s+models\/([a-zA-Z0-9._-]+)/i);
      return m?.[1] || null;
    };

    const triedModels = new Set<string>([modelUsed]);
    let response = await callGemini(modelUsed);

    // Smart multi-model fallback if the saved model is deprecated, retired for new users, or unavailable
    if (
      !response.ok &&
      (response.status === 404 ||
        response.status === 400 ||
        response.status === 403 ||
        /no longer available|deprecated|not found|not supported/i.test(
          response.json?.error?.message || ''
        ))
    ) {
      const candidates: string[] = [];
      const suggested = extractSuggestedModel(response.json?.error?.message);
      if (suggested && !triedModels.has(suggested)) {
        candidates.push(suggested);
      }

      const discovery = await fetchGeminiModels(apiKey);
      for (const m of [...discovery.textModels, ...DEFAULT_MODELS.gemini.text]) {
        if (m && !triedModels.has(m) && !candidates.includes(m)) {
          candidates.push(m);
        }
      }

      for (const candidate of candidates.slice(0, 6)) {
        triedModels.add(candidate);
        const attempt = await callGemini(candidate);
        if (attempt.ok) {
          modelUsed = candidate;
          response = attempt;
          break;
        }
        // If Google's error message on this candidate recommends another replacement, try it right away
        const nextSuggested = extractSuggestedModel(attempt.json?.error?.message);
        if (nextSuggested && !triedModels.has(nextSuggested)) {
          triedModels.add(nextSuggested);
          const suggestedAttempt = await callGemini(nextSuggested);
          if (suggestedAttempt.ok) {
            modelUsed = nextSuggested;
            response = suggestedAttempt;
            break;
          }
        }
      }
    }

    if (!response.ok) {
      throw new Error(
        response.json?.error?.message ||
          `Gemini API error (HTTP ${response.status}). Please verify your API key and quota.`
      );
    }

    const parts = response.json?.candidates?.[0]?.content?.parts || [];
    rawText = parts
      .map((p) => p.text || '')
      .filter(Boolean)
      .join('\n')
      .trim();

    if (!rawText) {
      throw new Error('Gemini returned an empty response. Please try rephrasing your prompt.');
    }
  } else {
    // OpenAI or Custom OpenAI-compatible
    const baseUrl =
      provider === 'openai'
        ? 'https://api.openai.com/v1'
        : normalizeBaseUrl(customBaseUrl);

    const messages = [
      { role: 'system', content: systemInstruction },
      ...recentHistory.map((h) => ({
        role: h.role,
        content: h.text,
      })),
      { role: 'user', content: finalUserPrompt },
    ];

    const body: Record<string, unknown> = {
      model: modelUsed,
      messages,
      temperature: mode === 'blog' ? 0.7 : 0.75,
      ...(mode === 'blog' && provider === 'openai'
        ? { response_format: { type: 'json_object' } }
        : {}),
    };

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90000),
    });

    const json = (await res.json().catch(() => ({}))) as {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string };
    };

    if (!res.ok) {
      throw new Error(
        json?.error?.message ||
          `AI provider error (HTTP ${res.status}). Check your API key, billing quota, or model name.`
      );
    }

    rawText = (json?.choices?.[0]?.message?.content || '').trim();
    if (!rawText) {
      throw new Error('AI provider returned an empty response.');
    }
  }

  if (mode === 'chat') {
    return {
      assistantReply: rawText,
      blog: null,
      modelUsed,
    };
  }

  // Parse structured blog JSON
  const parsed = parseJsonResponse(rawText);
  if (parsed && parsed.blog && typeof parsed.blog === 'object') {
    const blog = normalizeBlogDraft(
      parsed.blog as Record<string, unknown>,
      prompt,
      preferredCategory,
      preferredAuthor
    );
    const assistantReply =
      typeof parsed.assistantReply === 'string' && parsed.assistantReply.trim()
        ? parsed.assistantReply.trim()
        : `I have prepared the executive article "${blog.title}". You can preview, refine it via chat, generate an AI cover image, or publish it directly to the Blog Page.`;
    return { assistantReply, blog, modelUsed };
  }

  // If the model returned top-level blog fields without nesting under "blog"
  if (parsed && typeof parsed.title === 'string' && typeof parsed.content === 'string') {
    const blog = normalizeBlogDraft(parsed, prompt, preferredCategory, preferredAuthor);
    return {
      assistantReply: `I have drafted "${blog.title}" for your review. You can edit any detail, generate a custom cover image, or publish directly to /blogs.`,
      blog,
      modelUsed,
    };
  }

  // Graceful fallback if custom model ignored JSON formatting
  const fallbackBlog = normalizeBlogDraft(
    {
      title: prompt.length > 90 ? `${prompt.slice(0, 87)}...` : prompt,
      excerpt: rawText.slice(0, 220).replace(/\s+/g, ' ').trim(),
      content: rawText,
    },
    prompt,
    preferredCategory,
    preferredAuthor
  );

  return {
    assistantReply:
      'I generated a blog draft based on your prompt. Feel free to edit the title, excerpt, or sections before publishing.',
    blog: fallbackBlog,
    modelUsed,
  };
}

/**
 * Persists a generated image Buffer to public/uploads and returns the permanent /api/uploads/<file> URL
 * (or a base64 Data URL fallback on read-only serverless filesystems).
 */
export async function saveGeneratedImageBuffer(
  buffer: Buffer,
  mimeType: string
): Promise<{ url: string; savedToDisk: boolean }> {
  const ext = mimeType.includes('jpeg') || mimeType.includes('jpg')
    ? '.jpg'
    : mimeType.includes('webp')
      ? '.webp'
      : '.png';

  const uniqueId = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const filename = `ai-cover-${uniqueId}${ext}`;
  const uploadDir = path.join(process.cwd(), 'public', 'uploads');

  try {
    await fs.mkdir(uploadDir, { recursive: true });
    await fs.writeFile(path.join(uploadDir, filename), buffer);
    return {
      url: `/api/uploads/${filename}`,
      savedToDisk: true,
    };
  } catch (fsErr) {
    console.warn('Filesystem not writable; returning Data URL fallback:', fsErr);
    return {
      url: `data:${mimeType};base64,${buffer.toString('base64')}`,
      savedToDisk: false,
    };
  }
}

/**
 * Generates an image using the configured AI provider (Gemini native image / Imagen OR OpenAI).
 */
export async function generateAiImage(params: {
  provider: AiProviderType;
  apiKey: string;
  imageModel: string;
  customBaseUrl?: string | null;
  prompt: string;
  aspectRatio?: '16:9' | '1:1' | '4:3' | '9:16';
}): Promise<{
  imageUrl: string;
  modelUsed: string;
  caption?: string;
}> {
  const { provider, apiKey, imageModel, customBaseUrl, prompt, aspectRatio = '16:9' } = params;

  const framingCue =
    aspectRatio === '16:9'
      ? 'Wide cinematic 16:9 editorial blog cover composition.'
      : aspectRatio === '9:16'
        ? 'Vertical 9:16 portrait composition.'
        : aspectRatio === '4:3'
          ? 'Classic 4:3 editorial frame.'
          : 'Balanced 1:1 square composition.';

  const enrichedPrompt = `${prompt.trim()}. ${framingCue} Ultra-sharp, high-craft executive editorial quality, no garbled text or watermarks.`;

  if (provider === 'gemini') {
    const attemptGeminiModel = async (
      modelId: string
    ): Promise<{
      ok: boolean;
      status: number;
      error?: string;
      buffer?: Buffer;
      mimeType?: string;
      caption?: string;
    }> => {
      const lower = modelId.toLowerCase();

      // Path A: Imagen models (:predict)
      if (lower.startsWith('imagen')) {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            modelId
          )}:predict`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            body: JSON.stringify({
              instances: [{ prompt: enrichedPrompt }],
              parameters: {
                sampleCount: 1,
                aspectRatio,
              },
            }),
            signal: AbortSignal.timeout(90000),
          }
        );

        const json = (await res.json().catch(() => ({}))) as {
          predictions?: Array<{
            bytesBase64Encoded?: string;
            mimeType?: string;
          }>;
          error?: { message?: string };
        };

        if (!res.ok) {
          return {
            ok: false,
            status: res.status,
            error: json?.error?.message || `Imagen error (HTTP ${res.status})`,
          };
        }

        const pred = json.predictions?.[0];
        if (!pred?.bytesBase64Encoded) {
          return {
            ok: false,
            status: 500,
            error: 'Imagen returned no image bytes.',
          };
        }

        return {
          ok: true,
          status: 200,
          buffer: Buffer.from(pred.bytesBase64Encoded, 'base64'),
          mimeType: pred.mimeType || 'image/png',
        };
      }

      // Path B: Native Gemini multimodal image models (:generateContent)
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          modelId
        )}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [{ text: `Generate an image: ${enrichedPrompt}` }],
              },
            ],
            generationConfig: {
              responseModalities: ['TEXT', 'IMAGE'],
            },
          }),
          signal: AbortSignal.timeout(90000),
        }
      );

      const json = (await res.json().catch(() => ({}))) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{
              text?: string;
              inlineData?: { mimeType?: string; data?: string };
              inline_data?: { mime_type?: string; data?: string };
            }>;
          };
        }>;
        error?: { message?: string };
      };

      if (!res.ok) {
        return {
          ok: false,
          status: res.status,
          error: json?.error?.message || `Gemini Image error (HTTP ${res.status})`,
        };
      }

      const parts = json.candidates?.[0]?.content?.parts || [];
      let imageData: string | undefined;
      let mimeType = 'image/png';
      let caption: string | undefined;

      for (const p of parts) {
        if (p.text && !caption) {
          caption = p.text.trim();
        }
        const inline = p.inlineData || p.inline_data;
        if (inline?.data) {
          imageData = inline.data;
          mimeType =
            (p.inlineData?.mimeType || p.inline_data?.mime_type || 'image/png');
        }
      }

      if (!imageData) {
        return {
          ok: false,
          status: 500,
          error:
            caption ||
            `Model ${modelId} responded without image bytes. Try switching to a Gemini image model in API Settings.`,
        };
      }

      return {
        ok: true,
        status: 200,
        buffer: Buffer.from(imageData, 'base64'),
        mimeType,
        caption,
      };
    };

    // Try configured image model first
    const tried = new Set<string>();
    const initialModel = imageModel || DEFAULT_MODELS.gemini.defaultImage;
    tried.add(initialModel);
    let result = await attemptGeminiModel(initialModel);
    let usedModel = initialModel;

    // If configured model isn't found, retired, or unsupported, discover live available image models and retry
    if (
      !result.ok &&
      (result.status === 404 ||
        result.status === 400 ||
        result.status === 403 ||
        /no longer available|deprecated|not found|not supported/i.test(
          result.error || ''
        ))
    ) {
      const suggestedMatch = (result.error || '').match(
        /use\s+models\/([a-zA-Z0-9._-]+)/i
      );
      const discovery = await fetchGeminiModels(apiKey);
      const fallbackCandidates = [
        ...(suggestedMatch?.[1] ? [suggestedMatch[1]] : []),
        ...discovery.imageModels,
        ...DEFAULT_MODELS.gemini.image,
      ].filter((m, idx, arr) => m && !tried.has(m) && arr.indexOf(m) === idx);

      for (const candidate of fallbackCandidates.slice(0, 5)) {
        tried.add(candidate);
        const attempt = await attemptGeminiModel(candidate);
        if (attempt.ok) {
          result = attempt;
          usedModel = candidate;
          break;
        }
      }
    }

    if (!result.ok || !result.buffer) {
      throw new Error(
        result.error ||
          'Gemini image generation failed. Note: Some free-tier Gemini keys require billing enabled in Google AI Studio for image models.'
      );
    }

    const saved = await saveGeneratedImageBuffer(
      result.buffer,
      result.mimeType || 'image/png'
    );
    return {
      imageUrl: saved.url,
      modelUsed: usedModel,
      caption: result.caption,
    };
  }

  // OpenAI or Custom OpenAI-compatible Image Generation
  const baseUrl =
    provider === 'openai'
      ? 'https://api.openai.com/v1'
      : normalizeBaseUrl(customBaseUrl);
  const model = imageModel || DEFAULT_MODELS.openai.defaultImage;

  const isGptImage = model.toLowerCase().includes('gpt-image');
  const sizeMap: Record<string, string> = isGptImage
    ? {
        '16:9': '1536x1024',
        '4:3': '1536x1024',
        '1:1': '1024x1024',
        '9:16': '1024x1536',
      }
    : {
        '16:9': '1792x1024',
        '4:3': '1792x1024',
        '1:1': '1024x1024',
        '9:16': '1024x1792',
      };

  const payload: Record<string, unknown> = {
    model,
    prompt: enrichedPrompt,
    n: 1,
    size: sizeMap[aspectRatio] || '1024x1024',
    ...(isGptImage ? {} : { response_format: 'b64_json' }),
  };

  const res = await fetch(`${baseUrl}/images/generations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(90000),
  });

  const json = (await res.json().catch(() => ({}))) as {
    data?: Array<{ b64_json?: string; url?: string; revised_prompt?: string }>;
    error?: { message?: string };
  };

  if (!res.ok) {
    throw new Error(
      json?.error?.message || `Image generation error (HTTP ${res.status}).`
    );
  }

  const item = json.data?.[0];
  let buffer: Buffer | null = null;
  let mimeType = 'image/png';

  if (item?.b64_json) {
    buffer = Buffer.from(item.b64_json, 'base64');
  } else if (item?.url) {
    const imgRes = await fetch(item.url, { signal: AbortSignal.timeout(30000) });
    if (!imgRes.ok) {
      throw new Error('Failed to download generated image from provider URL.');
    }
    mimeType = imgRes.headers.get('content-type') || 'image/png';
    buffer = Buffer.from(await imgRes.arrayBuffer());
  }

  if (!buffer) {
    throw new Error('Provider returned no image data.');
  }

  const saved = await saveGeneratedImageBuffer(buffer, mimeType);
  return {
    imageUrl: saved.url,
    modelUsed: model,
    caption: item?.revised_prompt,
  };
}
