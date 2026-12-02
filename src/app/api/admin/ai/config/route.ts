import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { encryptApiKey, maskApiKey } from '@/lib/aiCrypto';
import { requireAdminAuth, getDecryptedAiConfig } from '@/lib/aiConfigHelper';
import {
  AiProviderType,
  DEFAULT_MODELS,
  validateProviderKey,
} from '@/lib/aiProviders';

export const runtime = 'nodejs';

export async function GET() {
  try {
    if (!(await requireAdminAuth())) {
      return NextResponse.json(
        { success: false, message: 'Administrative authentication required' },
        { status: 401 }
      );
    }

    const row = await prisma.aiConfig.findUnique({
      where: { id: 'default' },
    });

    if (!row || !row.encryptedApiKey) {
      return NextResponse.json({
        success: true,
        configured: false,
        data: null,
        defaults: DEFAULT_MODELS,
      });
    }

    return NextResponse.json({
      success: true,
      configured: true,
      data: {
        provider: row.provider,
        keyHint: row.keyHint,
        textModel: row.textModel,
        imageModel: row.imageModel,
        customBaseUrl: row.customBaseUrl,
        updatedAt: row.updatedAt,
      },
      defaults: DEFAULT_MODELS,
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

    // Allow updating models without re-typing API key if one is already stored for the same provider
    let effectiveApiKey = rawApiKey;
    if (!effectiveApiKey) {
      const existing = await getDecryptedAiConfig();
      if (existing && existing.provider === provider) {
        effectiveApiKey = existing.apiKey;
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

    // Validate key against the provider and discover available models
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

    const saved = await prisma.aiConfig.upsert({
      where: { id: 'default' },
      create: {
        id: 'default',
        provider,
        encryptedApiKey,
        keyHint,
        textModel: finalTextModel,
        imageModel: finalImageModel,
        customBaseUrl,
      },
      update: {
        provider,
        encryptedApiKey,
        keyHint,
        textModel: finalTextModel,
        imageModel: finalImageModel,
        customBaseUrl,
      },
    });

    return NextResponse.json({
      success: true,
      message: 'AI API key verified and saved. Redirecting to AI Studio...',
      warning: validation.warning,
      redirectTo: '/admin/ai/studio',
      data: {
        provider: saved.provider,
        keyHint: saved.keyHint,
        textModel: saved.textModel,
        imageModel: saved.imageModel,
        customBaseUrl: saved.customBaseUrl,
        updatedAt: saved.updatedAt,
      },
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

export async function DELETE() {
  try {
    if (!(await requireAdminAuth())) {
      return NextResponse.json(
        { success: false, message: 'Administrative authentication required' },
        { status: 401 }
      );
    }

    await prisma.aiConfig.deleteMany({
      where: { id: 'default' },
    });

    return NextResponse.json({
      success: true,
      message: 'AI API key disconnected and removed.',
    });
  } catch (error) {
    console.error('Error deleting AI config:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to remove AI configuration' },
      { status: 500 }
    );
  }
}
