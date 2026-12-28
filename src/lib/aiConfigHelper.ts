import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { verifyAdminToken } from '@/lib/auth';
import { decryptApiKey } from '@/lib/aiCrypto';
import { AiProviderType, DEFAULT_MODELS } from '@/lib/aiProviders';

export interface ActiveAiConfig {
  provider: AiProviderType;
  apiKey: string;
  keyHint: string;
  textModel: string;
  imageModel: string;
  customBaseUrl: string | null;
  updatedAt: Date;
}

export interface FullAiConfig {
  primaryProvider: AiProviderType;
  openai: ActiveAiConfig | null;
  gemini: ActiveAiConfig | null;
  custom: ActiveAiConfig | null;
  orderedProviders: ActiveAiConfig[];
  finnhubApiKey: string | null;
  finnhubKeyHint: string;
  alphaVantageApiKey: string | null;
  alphaVantageKeyHint: string;
  dynamicTokens: Record<string, string>;
  updatedAt: Date | null;
}

export const DEFAULT_DYNAMIC_TOKENS: Record<string, string> = {
  platform_name: 'GBN Circle',
  headquarters: 'India, UAE & Georgia',
  active_chapters: 'Mumbai, Delhi NCR, Dubai & Tbilisi',
  founding_mission: 'High-Trust Global Executive Networking',
};

export async function requireAdminAuth(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get('gbn_admin_session')?.value;
  if (!token) return false;
  const payload = await verifyAdminToken(token);
  return Boolean(payload);
}

function safeDecrypt(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    return decryptApiKey(raw);
  } catch {
    return null;
  }
}

/**
 * Loads ALL configured AI & market data provider credentials (OpenAI + Gemini + Custom + Finnhub + Alpha Vantage)
 * plus platform dynamic {{token}} settings.
 */
export async function getFullAiConfig(): Promise<FullAiConfig> {
  const row = await prisma.aiConfig.findUnique({
    where: { id: 'default' },
  });

  if (!row) {
    return {
      primaryProvider: 'openai',
      openai: null,
      gemini: null,
      custom: null,
      orderedProviders: [],
      finnhubApiKey: null,
      finnhubKeyHint: '',
      alphaVantageApiKey: null,
      alphaVantageKeyHint: '',
      dynamicTokens: { ...DEFAULT_DYNAMIC_TOKENS },
      updatedAt: null,
    };
  }

  const primaryProvider = (
    row.provider === 'openai' || row.provider === 'custom' ? row.provider : 'gemini'
  ) as AiProviderType;

  // Decrypt OpenAI slot
  let openai: ActiveAiConfig | null = null;
  const rawOpenaiEnc =
    row.openaiEncryptedKey ||
    (row.provider === 'openai' ? row.encryptedApiKey : null);
  const openaiDec = safeDecrypt(rawOpenaiEnc);
  if (openaiDec) {
    openai = {
      provider: 'openai',
      apiKey: openaiDec,
      keyHint: row.openaiKeyHint || (row.provider === 'openai' ? row.keyHint : ''),
      textModel: row.openaiTextModel || DEFAULT_MODELS.openai.defaultText,
      imageModel: row.openaiImageModel || DEFAULT_MODELS.openai.defaultImage,
      customBaseUrl: null,
      updatedAt: row.updatedAt,
    };
  }

  // Decrypt Gemini slot
  let gemini: ActiveAiConfig | null = null;
  const rawGeminiEnc =
    row.geminiEncryptedKey ||
    (row.provider === 'gemini' ? row.encryptedApiKey : null);
  const geminiDec = safeDecrypt(rawGeminiEnc);
  if (geminiDec) {
    gemini = {
      provider: 'gemini',
      apiKey: geminiDec,
      keyHint: row.geminiKeyHint || (row.provider === 'gemini' ? row.keyHint : ''),
      textModel: row.geminiTextModel || row.textModel || DEFAULT_MODELS.gemini.defaultText,
      imageModel: row.geminiImageModel || row.imageModel || DEFAULT_MODELS.gemini.defaultImage,
      customBaseUrl: null,
      updatedAt: row.updatedAt,
    };
  }

  // Decrypt Custom slot
  let custom: ActiveAiConfig | null = null;
  if (row.provider === 'custom' && row.encryptedApiKey) {
    const customDec = safeDecrypt(row.encryptedApiKey);
    if (customDec) {
      custom = {
        provider: 'custom',
        apiKey: customDec,
        keyHint: row.keyHint,
        textModel: row.textModel || DEFAULT_MODELS.custom.defaultText,
        imageModel: row.imageModel || DEFAULT_MODELS.custom.defaultImage,
        customBaseUrl: row.customBaseUrl,
        updatedAt: row.updatedAt,
      };
    }
  }

  // Market data providers (Finnhub & Alpha Vantage)
  const finnhubApiKey = safeDecrypt(row.finnhubEncryptedKey);
  const alphaVantageApiKey = safeDecrypt(row.alphaVantageEncryptedKey);

  // Dynamic {{token}} variables
  let parsedTokens: Record<string, string> = { ...DEFAULT_DYNAMIC_TOKENS };
  if (row.dynamicTokens) {
    try {
      const json = JSON.parse(row.dynamicTokens) as Record<string, unknown>;
      if (json && typeof json === 'object') {
        for (const [k, v] of Object.entries(json)) {
          if (k.trim() && v !== undefined && v !== null) {
            parsedTokens[k.trim()] = String(v).trim();
          }
        }
      }
    } catch {
      parsedTokens = { ...DEFAULT_DYNAMIC_TOKENS };
    }
  }

  // Build prioritized failover order: Primary -> Backup(s)
  const orderedProviders: ActiveAiConfig[] = [];
  const byType: Record<AiProviderType, ActiveAiConfig | null> = {
    openai,
    gemini,
    custom,
  };

  const priorityOrder: AiProviderType[] =
    primaryProvider === 'openai'
      ? ['openai', 'gemini', 'custom']
      : primaryProvider === 'custom'
        ? ['custom', 'openai', 'gemini']
        : ['gemini', 'openai', 'custom'];

  for (const p of priorityOrder) {
    const cfg = byType[p];
    if (cfg) orderedProviders.push(cfg);
  }

  return {
    primaryProvider,
    openai,
    gemini,
    custom,
    orderedProviders,
    finnhubApiKey,
    finnhubKeyHint: row.finnhubKeyHint || '',
    alphaVantageApiKey,
    alphaVantageKeyHint: row.alphaVantageKeyHint || '',
    dynamicTokens: parsedTokens,
    updatedAt: row.updatedAt,
  };
}

export async function getDecryptedAiConfig(): Promise<ActiveAiConfig | null> {
  const full = await getFullAiConfig();
  return full.orderedProviders[0] || null;
}
