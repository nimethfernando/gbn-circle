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
  updatedAt: Date | null;
}

export async function requireAdminAuth(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get('gbn_admin_session')?.value;
  if (!token) return false;
  const payload = await verifyAdminToken(token);
  return Boolean(payload);
}

/**
 * Loads ALL configured AI provider credentials (OpenAI + Google Gemini + Custom)
 * ordered with the chosen Primary provider first and Backup provider second.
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
      updatedAt: null,
    };
  }

  const primaryProvider = (
    row.provider === 'openai' || row.provider === 'custom' ? row.provider : 'gemini'
  ) as AiProviderType;

  // Decrypt OpenAI slot (or legacy single key if provider === 'openai')
  let openai: ActiveAiConfig | null = null;
  const rawOpenaiEnc =
    row.openaiEncryptedKey ||
    (row.provider === 'openai' ? row.encryptedApiKey : null);
  if (rawOpenaiEnc) {
    const key = decryptApiKey(rawOpenaiEnc);
    if (key) {
      openai = {
        provider: 'openai',
        apiKey: key,
        keyHint: row.openaiKeyHint || (row.provider === 'openai' ? row.keyHint : ''),
        textModel: row.openaiTextModel || DEFAULT_MODELS.openai.defaultText,
        imageModel: row.openaiImageModel || DEFAULT_MODELS.openai.defaultImage,
        customBaseUrl: null,
        updatedAt: row.updatedAt,
      };
    }
  }

  // Decrypt Gemini slot (or legacy single key if provider === 'gemini')
  let gemini: ActiveAiConfig | null = null;
  const rawGeminiEnc =
    row.geminiEncryptedKey ||
    (row.provider === 'gemini' ? row.encryptedApiKey : null);
  if (rawGeminiEnc) {
    const key = decryptApiKey(rawGeminiEnc);
    if (key) {
      gemini = {
        provider: 'gemini',
        apiKey: key,
        keyHint: row.geminiKeyHint || (row.provider === 'gemini' ? row.keyHint : ''),
        textModel: row.geminiTextModel || row.textModel || DEFAULT_MODELS.gemini.defaultText,
        imageModel: row.geminiImageModel || row.imageModel || DEFAULT_MODELS.gemini.defaultImage,
        customBaseUrl: null,
        updatedAt: row.updatedAt,
      };
    }
  }

  // Decrypt Custom slot
  let custom: ActiveAiConfig | null = null;
  if (row.provider === 'custom' && row.encryptedApiKey) {
    const key = decryptApiKey(row.encryptedApiKey);
    if (key) {
      custom = {
        provider: 'custom',
        apiKey: key,
        keyHint: row.keyHint,
        textModel: row.textModel || DEFAULT_MODELS.custom.defaultText,
        imageModel: row.imageModel || DEFAULT_MODELS.custom.defaultImage,
        customBaseUrl: row.customBaseUrl,
        updatedAt: row.updatedAt,
      };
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
    updatedAt: row.updatedAt,
  };
}

export async function getDecryptedAiConfig(): Promise<ActiveAiConfig | null> {
  const full = await getFullAiConfig();
  return full.orderedProviders[0] || null;
}
