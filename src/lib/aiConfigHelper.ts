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

export async function requireAdminAuth(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get('gbn_admin_session')?.value;
  if (!token) return false;
  const payload = await verifyAdminToken(token);
  return Boolean(payload);
}

export async function getDecryptedAiConfig(): Promise<ActiveAiConfig | null> {
  const row = await prisma.aiConfig.findUnique({
    where: { id: 'default' },
  });

  if (!row || !row.encryptedApiKey) {
    return null;
  }

  const provider = (
    row.provider === 'openai' || row.provider === 'custom' ? row.provider : 'gemini'
  ) as AiProviderType;

  const apiKey = decryptApiKey(row.encryptedApiKey);
  if (!apiKey) return null;

  return {
    provider,
    apiKey,
    keyHint: row.keyHint,
    textModel: row.textModel || DEFAULT_MODELS[provider].defaultText,
    imageModel: row.imageModel || DEFAULT_MODELS[provider].defaultImage,
    customBaseUrl: row.customBaseUrl,
    updatedAt: row.updatedAt,
  };
}
