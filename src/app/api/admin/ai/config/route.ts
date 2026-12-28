import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { encryptApiKey, maskApiKey } from '@/lib/aiCrypto';
import {
  requireAdminAuth,
  getFullAiConfig,
} from '@/lib/aiConfigHelper';
import { clearDynamicTokenCache } from '@/lib/tokenInterpolation';
import {
  AiProviderType,
  DEFAULT_MODELS,
  validateProviderKey,
} from '@/lib/aiProviders';

export const runtime = 'nodejs';

function buildConfigResponse(full: Awaited<ReturnType<typeof getFullAiConfig>>) {
  const active = full.orderedProviders[0] || null;
  const backup = full.orderedProviders[1] || null;

  return {
    configured: full.orderedProviders.length > 0,
    primaryProvider: full.primaryProvider,
    activeProvider: active?.provider || 'built-in',
    backupProvider: backup?.provider || null,
    // Backwards-compatible single-config view
    data: active
      ? {
          provider: active.provider,
          keyHint: active.keyHint,
          textModel: active.textModel,
          imageModel: active.imageModel,
          customBaseUrl: active.customBaseUrl,
          updatedAt: active.updatedAt,
        }
      : null,
    // Full dual-AI view
    providers: {
      openai: {
        configured: Boolean(full.openai),
        keyHint: full.openai?.keyHint || '',
        textModel: full.openai?.textModel || DEFAULT_MODELS.openai.defaultText,
        imageModel: full.openai?.imageModel || DEFAULT_MODELS.openai.defaultImage,
      },
      gemini: {
        configured: Boolean(full.gemini),
        keyHint: full.gemini?.keyHint || '',
        textModel: full.gemini?.textModel || DEFAULT_MODELS.gemini.defaultText,
        imageModel: full.gemini?.imageModel || DEFAULT_MODELS.gemini.defaultImage,
      },
      custom: {
        configured: Boolean(full.custom),
        keyHint: full.custom?.keyHint || '',
        textModel: full.custom?.textModel || DEFAULT_MODELS.custom.defaultText,
        imageModel: full.custom?.imageModel || DEFAULT_MODELS.custom.defaultImage,
        customBaseUrl: full.custom?.customBaseUrl || '',
      },
    },
    marketProviders: {
      finnhub: {
        configured: Boolean(full.finnhubApiKey),
        keyHint: full.finnhubKeyHint,
      },
      alphaVantage: {
        configured: Boolean(full.alphaVantageApiKey),
        keyHint: full.alphaVantageKeyHint,
      },
    },
    dynamicTokens: full.dynamicTokens,
    defaults: DEFAULT_MODELS,
  };
}

export async function GET() {
  try {
    if (!(await requireAdminAuth())) {
      return NextResponse.json(
        { success: false, message: 'Administrative authentication required' },
        { status: 401 }
      );
    }

    const full = await getFullAiConfig();
    return NextResponse.json({
      success: true,
      ...buildConfigResponse(full),
    });
  } catch (error) {
    console.error('Error fetching AI config:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to load AI configuration' },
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

    // Dual-AI Key Management Mode (save/update OpenAI + Gemini keys + primary selection together)
    if (body.mode === 'dual') {
      const existingRow = await prisma.aiConfig.findUnique({ where: { id: 'default' } });
      const primaryProvider: AiProviderType =
        body.primaryProvider === 'openai' || body.primaryProvider === 'custom'
          ? body.primaryProvider
          : 'gemini';

      const warnings: string[] = [];

      let openaiEncryptedKey = existingRow?.openaiEncryptedKey || null;
      let openaiKeyHint = existingRow?.openaiKeyHint || '';
      let openaiTextModel =
        (typeof body.openaiTextModel === 'string' && body.openaiTextModel.trim()) ||
        existingRow?.openaiTextModel ||
        DEFAULT_MODELS.openai.defaultText;
      let openaiImageModel =
        (typeof body.openaiImageModel === 'string' && body.openaiImageModel.trim()) ||
        existingRow?.openaiImageModel ||
        DEFAULT_MODELS.openai.defaultImage;

      if (body.removeOpenai) {
        openaiEncryptedKey = null;
        openaiKeyHint = '';
      } else if (typeof body.openaiApiKey === 'string' && body.openaiApiKey.trim()) {
        const cleanKey = body.openaiApiKey.trim();
        const check = await validateProviderKey('openai', cleanKey);
        if (!check.valid) {
          return NextResponse.json(
            {
              success: false,
              message: `OpenAI key error: ${check.error || 'Invalid OpenAI API key.'}`,
            },
            { status: 400 }
          );
        }
        if (check.warning) warnings.push(check.warning);
        openaiEncryptedKey = encryptApiKey(cleanKey);
        openaiKeyHint = maskApiKey(cleanKey);
        if (!body.openaiTextModel && check.recommendedTextModel) {
          openaiTextModel = check.recommendedTextModel;
        }
        if (!body.openaiImageModel && check.recommendedImageModel) {
          openaiImageModel = check.recommendedImageModel;
        }
      }

      let geminiEncryptedKey = existingRow?.geminiEncryptedKey || null;
      let geminiKeyHint = existingRow?.geminiKeyHint || '';
      let geminiTextModel =
        (typeof body.geminiTextModel === 'string' && body.geminiTextModel.trim()) ||
        existingRow?.geminiTextModel ||
        DEFAULT_MODELS.gemini.defaultText;
      let geminiImageModel =
        (typeof body.geminiImageModel === 'string' && body.geminiImageModel.trim()) ||
        existingRow?.geminiImageModel ||
        DEFAULT_MODELS.gemini.defaultImage;

      if (body.removeGemini) {
        geminiEncryptedKey = null;
        geminiKeyHint = '';
      } else if (typeof body.geminiApiKey === 'string' && body.geminiApiKey.trim()) {
        const cleanKey = body.geminiApiKey.trim();
        const check = await validateProviderKey('gemini', cleanKey);
        if (!check.valid) {
          return NextResponse.json(
            {
              success: false,
              message: `Google Gemini key error: ${check.error || 'Invalid Gemini API key.'}`,
            },
            { status: 400 }
          );
        }
        if (check.warning) warnings.push(check.warning);
        geminiEncryptedKey = encryptApiKey(cleanKey);
        geminiKeyHint = maskApiKey(cleanKey);
        if (!body.geminiTextModel && check.recommendedTextModel) {
          geminiTextModel = check.recommendedTextModel;
        }
        if (!body.geminiImageModel && check.recommendedImageModel) {
          geminiImageModel = check.recommendedImageModel;
        }
      }

      // Optional Finnhub, Alpha Vantage, and platform {{token}} variables
      let finnhubEncryptedKey = existingRow?.finnhubEncryptedKey || null;
      let finnhubKeyHint = existingRow?.finnhubKeyHint || '';
      if (body.removeFinnhub) {
        finnhubEncryptedKey = null;
        finnhubKeyHint = '';
      } else if (typeof body.finnhubApiKey === 'string' && body.finnhubApiKey.trim()) {
        const clean = body.finnhubApiKey.trim();
        finnhubEncryptedKey = encryptApiKey(clean);
        finnhubKeyHint = maskApiKey(clean);
      }

      let alphaVantageEncryptedKey = existingRow?.alphaVantageEncryptedKey || null;
      let alphaVantageKeyHint = existingRow?.alphaVantageKeyHint || '';
      if (body.removeAlphaVantage) {
        alphaVantageEncryptedKey = null;
        alphaVantageKeyHint = '';
      } else if (typeof body.alphaVantageApiKey === 'string' && body.alphaVantageApiKey.trim()) {
        const clean = body.alphaVantageApiKey.trim();
        alphaVantageEncryptedKey = encryptApiKey(clean);
        alphaVantageKeyHint = maskApiKey(clean);
      }

      let dynamicTokensJson = existingRow?.dynamicTokens || null;
      if (body.dynamicTokens && typeof body.dynamicTokens === 'object') {
        const cleanedMap: Record<string, string> = {};
        for (const [k, v] of Object.entries(body.dynamicTokens as Record<string, unknown>)) {
          const cleanKey = k.replace(/[^a-zA-Z0-9_.-]/g, '').trim();
          const cleanVal = String(v ?? '').trim();
          if (cleanKey && cleanVal) cleanedMap[cleanKey] = cleanVal;
        }
        dynamicTokensJson = JSON.stringify(cleanedMap);
      }

      // Mirror primary provider into legacy columns for seamless compatibility
      const mirrorEnc =
        primaryProvider === 'openai'
          ? openaiEncryptedKey || geminiEncryptedKey || ''
          : geminiEncryptedKey || openaiEncryptedKey || '';
      const mirrorHint =
        primaryProvider === 'openai'
          ? openaiKeyHint || geminiKeyHint || ''
          : geminiKeyHint || openaiKeyHint || '';
      const mirrorText =
        primaryProvider === 'openai' ? openaiTextModel : geminiTextModel;
      const mirrorImg =
        primaryProvider === 'openai' ? openaiImageModel : geminiImageModel;

      await prisma.aiConfig.upsert({
        where: { id: 'default' },
        create: {
          id: 'default',
          provider: primaryProvider,
          encryptedApiKey: mirrorEnc,
          keyHint: mirrorHint,
          textModel: mirrorText,
          imageModel: mirrorImg,
          openaiEncryptedKey,
          openaiKeyHint,
          openaiTextModel,
          openaiImageModel,
          geminiEncryptedKey,
          geminiKeyHint,
          geminiTextModel,
          geminiImageModel,
          finnhubEncryptedKey,
          finnhubKeyHint,
          alphaVantageEncryptedKey,
          alphaVantageKeyHint,
          dynamicTokens: dynamicTokensJson,
        },
        update: {
          provider: primaryProvider,
          encryptedApiKey: mirrorEnc,
          keyHint: mirrorHint,
          textModel: mirrorText,
          imageModel: mirrorImg,
          openaiEncryptedKey,
          openaiKeyHint,
          openaiTextModel,
          openaiImageModel,
          geminiEncryptedKey,
          geminiKeyHint,
          geminiTextModel,
          geminiImageModel,
          finnhubEncryptedKey,
          finnhubKeyHint,
          alphaVantageEncryptedKey,
          alphaVantageKeyHint,
          dynamicTokens: dynamicTokensJson,
        },
      });
      clearDynamicTokenCache();

      const updatedFull = await getFullAiConfig();
      return NextResponse.json({
        success: true,
        message:
          updatedFull.orderedProviders.length === 2
            ? 'Dual AI keys saved! Primary + Automatic Backup failover is active.'
            : updatedFull.orderedProviders.length === 1
              ? `AI configuration saved (${updatedFull.orderedProviders[0].provider.toUpperCase()} active, built-in fallback on standby).`
              : 'AI settings updated (built-in editorial fallback writer is active).',
        warning: warnings.join(' ') || undefined,
        redirectTo: '/admin/ai/studio',
        ...buildConfigResponse(updatedFull),
      });
    }

    // Legacy / Single-provider test & save mode (preserves full backwards compatibility)
    const provider: AiProviderType =
      body.provider === 'openai' || body.provider === 'custom'
        ? body.provider
        : 'gemini';

    const rawApiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    const customBaseUrl =
      typeof body.customBaseUrl === 'string' && body.customBaseUrl.trim()
        ? body.customBaseUrl.trim()
        : null;
    const requestedTextModel =
      typeof body.textModel === 'string' ? body.textModel.trim() : '';
    const requestedImageModel =
      typeof body.imageModel === 'string' ? body.imageModel.trim() : '';
    const testOnly = Boolean(body.testOnly);

    const existingFull = await getFullAiConfig();
    let effectiveApiKey = rawApiKey;
    if (!effectiveApiKey) {
      const existingSlot =
        provider === 'openai'
          ? existingFull.openai
          : provider === 'custom'
            ? existingFull.custom
            : existingFull.gemini;
      if (existingSlot) {
        effectiveApiKey = existingSlot.apiKey;
      }
    }

    if (!effectiveApiKey) {
      return NextResponse.json(
        { success: false, message: 'Please enter a valid AI API key.' },
        { status: 400 }
      );
    }

    if (provider === 'custom' && !customBaseUrl) {
      return NextResponse.json(
        {
          success: false,
          message: 'Base URL is required for custom OpenAI-compatible providers.',
        },
        { status: 400 }
      );
    }

    const validation = await validateProviderKey(
      provider,
      effectiveApiKey,
      customBaseUrl
    );

    if (!validation.valid) {
      return NextResponse.json(
        {
          success: false,
          message: validation.error || 'API key validation failed.',
        },
        { status: 400 }
      );
    }

    if (testOnly) {
      return NextResponse.json({
        success: true,
        message: 'API key verified successfully!',
        warning: validation.warning,
        availableModels: {
          text: validation.textModels,
          image: validation.imageModels,
          recommendedTextModel: validation.recommendedTextModel,
          recommendedImageModel: validation.recommendedImageModel,
        },
      });
    }

    const finalTextModel =
      requestedTextModel ||
      validation.recommendedTextModel ||
      DEFAULT_MODELS[provider].defaultText;
    const finalImageModel =
      requestedImageModel ||
      validation.recommendedImageModel ||
      DEFAULT_MODELS[provider].defaultImage;

    const encryptedApiKey = encryptApiKey(effectiveApiKey);
    const keyHint = maskApiKey(effectiveApiKey);

    const providerSlotPatch =
      provider === 'openai'
        ? {
            openaiEncryptedKey: encryptedApiKey,
            openaiKeyHint: keyHint,
            openaiTextModel: finalTextModel,
            openaiImageModel: finalImageModel,
          }
        : provider === 'gemini'
          ? {
              geminiEncryptedKey: encryptedApiKey,
              geminiKeyHint: keyHint,
              geminiTextModel: finalTextModel,
              geminiImageModel: finalImageModel,
            }
          : {};

    await prisma.aiConfig.upsert({
      where: { id: 'default' },
      create: {
        id: 'default',
        provider,
        encryptedApiKey,
        keyHint,
        textModel: finalTextModel,
        imageModel: finalImageModel,
        customBaseUrl,
        ...providerSlotPatch,
      },
      update: {
        provider,
        encryptedApiKey,
        keyHint,
        textModel: finalTextModel,
        imageModel: finalImageModel,
        customBaseUrl,
        ...providerSlotPatch,
      },
    });

    const updatedFull = await getFullAiConfig();
    return NextResponse.json({
      success: true,
      message: 'AI API key verified and saved. Redirecting to AI Studio...',
      warning: validation.warning,
      redirectTo: '/admin/ai/studio',
      ...buildConfigResponse(updatedFull),
      availableModels: {
        text: validation.textModels,
        image: validation.imageModels,
      },
    });
  } catch (error) {
    console.error('Error saving AI config:', error);
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error ? error.message : 'Failed to save AI configuration',
      },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    if (!(await requireAdminAuth())) {
      return NextResponse.json(
        { success: false, message: 'Administrative authentication required' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(req.url);
    const targetProvider = searchParams.get('provider');

    if (targetProvider === 'openai' || targetProvider === 'gemini') {
      const existing = await prisma.aiConfig.findUnique({ where: { id: 'default' } });
      if (existing) {
        if (targetProvider === 'openai') {
          await prisma.aiConfig.update({
            where: { id: 'default' },
            data: {
              openaiEncryptedKey: null,
              openaiKeyHint: '',
              ...(existing.provider === 'openai'
                ? {
                    provider: existing.geminiEncryptedKey ? 'gemini' : 'openai',
                    encryptedApiKey: existing.geminiEncryptedKey || '',
                    keyHint: existing.geminiKeyHint || '',
                  }
                : {}),
            },
          });
        } else {
          await prisma.aiConfig.update({
            where: { id: 'default' },
            data: {
              geminiEncryptedKey: null,
              geminiKeyHint: '',
              ...(existing.provider === 'gemini'
                ? {
                    provider: existing.openaiEncryptedKey ? 'openai' : 'gemini',
                    encryptedApiKey: existing.openaiEncryptedKey || '',
                    keyHint: existing.openaiKeyHint || '',
                  }
                : {}),
            },
          });
        }
      }

      const updatedFull = await getFullAiConfig();
      return NextResponse.json({
        success: true,
        message: `${targetProvider === 'openai' ? 'OpenAI' : 'Google Gemini'} API key removed.`,
        ...buildConfigResponse(updatedFull),
      });
    }

    await prisma.aiConfig.deleteMany({
      where: { id: 'default' },
    });

    const updatedFull = await getFullAiConfig();
    return NextResponse.json({
      success: true,
      message: 'All AI API keys removed. Built-in editorial fallback writer remains available.',
      ...buildConfigResponse(updatedFull),
    });
  } catch (error) {
    console.error('Error deleting AI config:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to remove AI configuration' },
      { status: 500 }
    );
  }
}
