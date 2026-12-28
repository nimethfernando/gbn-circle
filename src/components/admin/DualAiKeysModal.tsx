'use client';

import { useState } from 'react';
import {
  X,
  KeyRound,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  Trash2,
  Loader2,
  Sparkles,
  ExternalLink,
} from 'lucide-react';

export interface DualAiConfigState {
  configured: boolean;
  primaryProvider: 'openai' | 'gemini' | 'custom';
  activeProvider: string;
  backupProvider: string | null;
  providers: {
    openai: {
      configured: boolean;
      keyHint: string;
      textModel: string;
      imageModel: string;
    };
    gemini: {
      configured: boolean;
      keyHint: string;
      textModel: string;
      imageModel: string;
    };
  };
  marketProviders?: {
    finnhub: { configured: boolean; keyHint: string };
    alphaVantage: { configured: boolean; keyHint: string };
  };
  dynamicTokens?: Record<string, string>;
}

interface Props {
  config: DualAiConfigState;
  onClose: () => void;
  onUpdated: (nextConfig: DualAiConfigState) => void;
  onNotify: (type: 'success' | 'error' | 'warning', text: string) => void;
}

export default function DualAiKeysModal({
  config,
  onClose,
  onUpdated,
  onNotify,
}: Props) {
  const [primaryProvider, setPrimaryProvider] = useState<'openai' | 'gemini'>(
    config.primaryProvider === 'openai' ? 'openai' : 'gemini'
  );
  const [openaiKey, setOpenaiKey] = useState('');
  const [geminiKey, setGeminiKey] = useState('');
  const [showOpenai, setShowOpenai] = useState(false);
  const [showGemini, setShowGemini] = useState(false);
  const [openaiTextModel, setOpenaiTextModel] = useState(
    config.providers.openai.textModel || 'gpt-4o-mini'
  );
  const [openaiImageModel, setOpenaiImageModel] = useState(
    config.providers.openai.imageModel || 'gpt-image-1'
  );
  const [geminiTextModel, setGeminiTextModel] = useState(
    config.providers.gemini.textModel || 'gemini-3.5-flash-lite'
  );
  const [geminiImageModel, setGeminiImageModel] = useState(
    config.providers.gemini.imageModel || 'gemini-3.1-flash-image'
  );
  const [finnhubKey, setFinnhubKey] = useState('');
  const [alphaVantageKey, setAlphaVantageKey] = useState('');
  const [tokensText, setTokensText] = useState(() =>
    Object.entries(config.dynamicTokens || {})
      .map(([k, v]) => `${k}=${v}`)
      .join('\n')
  );
  const [saving, setSaving] = useState(false);
  const [removingProvider, setRemovingProvider] = useState<'openai' | 'gemini' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSaveDual = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const parsedTokens: Record<string, string> = {};
      for (const line of tokensText.split('\n')) {
        const idx = line.indexOf('=');
        if (idx > 0) {
          const k = line.slice(0, idx).trim();
          const v = line.slice(idx + 1).trim();
          if (k && v) parsedTokens[k] = v;
        }
      }

      const res = await fetch('/api/admin/ai/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'dual',
          primaryProvider,
          openaiApiKey: openaiKey.trim() || undefined,
          openaiTextModel: openaiTextModel.trim(),
          openaiImageModel: openaiImageModel.trim(),
          geminiApiKey: geminiKey.trim() || undefined,
          geminiTextModel: geminiTextModel.trim(),
          geminiImageModel: geminiImageModel.trim(),
          finnhubApiKey: finnhubKey.trim() || undefined,
          alphaVantageApiKey: alphaVantageKey.trim() || undefined,
          dynamicTokens: parsedTokens,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || 'Could not validate or save AI keys.');
        return;
      }

      onUpdated({
        configured: Boolean(json.configured),
        primaryProvider: json.primaryProvider || primaryProvider,
        activeProvider: json.activeProvider || 'built-in',
        backupProvider: json.backupProvider || null,
        providers: json.providers || config.providers,
        marketProviders: json.marketProviders || config.marketProviders,
        dynamicTokens: json.dynamicTokens || parsedTokens,
      });
      onNotify('success', json.message || 'AI provider keys updated!');
      onClose();
    } catch {
      setError('Network error while saving AI configuration.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveOne = async (target: 'openai' | 'gemini') => {
    if (!confirm(`Remove the stored ${target === 'openai' ? 'OpenAI' : 'Google Gemini'} API key?`)) {
      return;
    }
    setRemovingProvider(target);
    setError(null);
    try {
      const res = await fetch(`/api/admin/ai/config?provider=${target}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (json.success && json.providers) {
        onUpdated({
          configured: Boolean(json.configured),
          primaryProvider: json.primaryProvider || 'gemini',
          activeProvider: json.activeProvider || 'built-in',
          backupProvider: json.backupProvider || null,
          providers: json.providers,
        });
        if (target === 'openai') setOpenaiKey('');
        if (target === 'gemini') setGeminiKey('');
        onNotify('success', json.message || 'Key removed.');
      }
    } catch {
      setError('Failed to remove key.');
    } finally {
      setRemovingProvider(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-[#0b1021] border border-[#c5a059]/45 rounded-2xl w-full max-w-2xl shadow-2xl my-6 overflow-hidden">
        <div className="px-6 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#c5a059]/15 border border-[#c5a059]/40 flex items-center justify-center text-[#c5a059]">
              <KeyRound size={16} />
            </div>
            <div>
              <h3 className="font-bold text-sm text-white">
                Dual AI Keys &amp; Automatic Failover Settings
              </h3>
              <p className="text-[11px] text-slate-400">
                Paste, hide, update, or remove OpenAI and Gemini keys directly here — zero server editing required.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSaveDual} className="p-6 space-y-5 text-xs max-h-[80vh] overflow-y-auto">
          {/* Primary AI Selector */}
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[#c5a059] mb-2">
              1. Choose Primary AI (Other Key Automatically Acts as Backup)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPrimaryProvider('openai')}
                className={`p-3.5 rounded-xl border text-left transition ${
                  primaryProvider === 'openai'
                    ? 'bg-[#c5a059]/15 border-[#c5a059] ring-1 ring-[#c5a059]/40'
                    : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white text-xs">OpenAI Primary</span>
                  {primaryProvider === 'openai' && (
                    <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#c5a059] text-black">
                      Primary
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Uses OpenAI first, automatically switches to Google Gemini if OpenAI runs out of credits.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setPrimaryProvider('gemini')}
                className={`p-3.5 rounded-xl border text-left transition ${
                  primaryProvider === 'gemini'
                    ? 'bg-[#c5a059]/15 border-[#c5a059] ring-1 ring-[#c5a059]/40'
                    : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white text-xs">Google Gemini Primary</span>
                  {primaryProvider === 'gemini' && (
                    <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#c5a059] text-black">
                      Primary
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Uses Google Gemini first, automatically switches to OpenAI if Gemini hits quota limits.
                </p>
              </button>
            </div>
          </div>

          {/* OpenAI Slot */}
          <div className="p-4 rounded-xl bg-slate-950/90 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm text-white">OpenAI API Key</span>
                {config.providers.openai.configured ? (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-950 border border-emerald-600/50 text-emerald-300 text-[10px] font-semibold flex items-center gap-1">
                    <CheckCircle2 size={10} /> Connected ({config.providers.openai.keyHint})
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 text-[10px]">
                    Not configured
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <a
                  href="https://platform.openai.com/api-keys"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] text-[#c5a059] hover:text-[#f3d27a] flex items-center gap-1"
                >
                  Get Key <ExternalLink size={10} />
                </a>
                {config.providers.openai.configured && (
                  <button
                    type="button"
                    disabled={removingProvider === 'openai'}
                    onClick={() => handleRemoveOne('openai')}
                    className="p-1.5 rounded-lg bg-red-950/60 hover:bg-red-900 text-red-300 border border-red-800/60"
                    title="Remove OpenAI key"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            </div>

            <div className="relative">
              <input
                type={showOpenai ? 'text' : 'password'}
                value={openaiKey}
                onChange={(e) => setOpenaiKey(e.target.value)}
                placeholder={
                  config.providers.openai.configured
                    ? `Saved (${config.providers.openai.keyHint}) — paste new sk-... key to replace`
                    : 'sk-proj-...'
                }
                autoComplete="off"
                className="w-full bg-slate-900 border border-slate-800 focus:border-[#c5a059] rounded-lg pl-3 pr-10 py-2.5 text-white font-mono text-xs outline-none"
              />
              <button
                type="button"
                onClick={() => setShowOpenai((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1"
              >
                {showOpenai ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Text Model</label>
                <input
                  type="text"
                  value={openaiTextModel}
                  onChange={(e) => setOpenaiTextModel(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-200 font-mono text-[11px] outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Image Model</label>
                <input
                  type="text"
                  value={openaiImageModel}
                  onChange={(e) => setOpenaiImageModel(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-200 font-mono text-[11px] outline-none"
                />
              </div>
            </div>
          </div>

          {/* Gemini Slot */}
          <div className="p-4 rounded-xl bg-slate-950/90 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm text-white">Google Gemini API Key</span>
                {config.providers.gemini.configured ? (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-950 border border-emerald-600/50 text-emerald-300 text-[10px] font-semibold flex items-center gap-1">
                    <CheckCircle2 size={10} /> Connected ({config.providers.gemini.keyHint})
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 text-[10px]">
                    Not configured
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] text-[#c5a059] hover:text-[#f3d27a] flex items-center gap-1"
                >
                  Get Key <ExternalLink size={10} />
                </a>
                {config.providers.gemini.configured && (
                  <button
                    type="button"
                    disabled={removingProvider === 'gemini'}
                    onClick={() => handleRemoveOne('gemini')}
                    className="p-1.5 rounded-lg bg-red-950/60 hover:bg-red-900 text-red-300 border border-red-800/60"
                    title="Remove Gemini key"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            </div>

            <div className="relative">
              <input
                type={showGemini ? 'text' : 'password'}
                value={geminiKey}
                onChange={(e) => setGeminiKey(e.target.value)}
                placeholder={
                  config.providers.gemini.configured
                    ? `Saved (${config.providers.gemini.keyHint}) — paste new AIza... key to replace`
                    : 'AIzaSy...'
                }
                autoComplete="off"
                className="w-full bg-slate-900 border border-slate-800 focus:border-[#c5a059] rounded-lg pl-3 pr-10 py-2.5 text-white font-mono text-xs outline-none"
              />
              <button
                type="button"
                onClick={() => setShowGemini((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1"
              >
                {showGemini ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Text Model</label>
                <input
                  type="text"
                  value={geminiTextModel}
                  onChange={(e) => setGeminiTextModel(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-200 font-mono text-[11px] outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Image Model</label>
                <input
                  type="text"
                  value={geminiImageModel}
                  onChange={(e) => setGeminiImageModel(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-200 font-mono text-[11px] outline-none"
                />
              </div>
            </div>
          </div>

          {/* Market Data Feeds (Finnhub + Alpha Vantage) & Dynamic {{token}} Variables */}
          <div className="p-4 rounded-xl bg-slate-950/90 border border-slate-800 space-y-3">
            <div>
              <span className="font-bold text-sm text-white block">
                Market News Wire Keys &amp; Dynamic {'{{token}}'} Variables (Optional)
              </span>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Hourly news wire sync automatically uses global business RSS even without keys; add Finnhub or Alpha Vantage for enriched market feeds.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">
                  Finnhub API Key{' '}
                  {config.marketProviders?.finnhub?.configured && (
                    <span className="text-emerald-400">
                      ({config.marketProviders.finnhub.keyHint})
                    </span>
                  )}
                </label>
                <input
                  type="password"
                  value={finnhubKey}
                  onChange={(e) => setFinnhubKey(e.target.value)}
                  placeholder="Optional Finnhub token..."
                  autoComplete="off"
                  className="w-full bg-slate-900 border border-slate-800 focus:border-[#c5a059] rounded-lg px-2.5 py-2 text-white font-mono text-[11px] outline-none"
                />
              </div>

              <div>
                <label className="block text-[10px] text-slate-400 mb-1">
                  Alpha Vantage API Key{' '}
                  {config.marketProviders?.alphaVantage?.configured && (
                    <span className="text-emerald-400">
                      ({config.marketProviders.alphaVantage.keyHint})
                    </span>
                  )}
                </label>
                <input
                  type="password"
                  value={alphaVantageKey}
                  onChange={(e) => setAlphaVantageKey(e.target.value)}
                  placeholder="Optional Alpha Vantage key..."
                  autoComplete="off"
                  className="w-full bg-slate-900 border border-slate-800 focus:border-[#c5a059] rounded-lg px-2.5 py-2 text-white font-mono text-[11px] outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                Dynamic {'{{token}}'} Platform Variables (one <code className="text-[#c5a059]">key=value</code> per line; built-in live tokens: <code className="text-slate-300">{'{{member_count}}'}</code>, <code className="text-slate-300">{'{{published_blogs}}'}</code>, <code className="text-slate-300">{'{{current_year}}'}</code>)
              </label>
              <textarea
                rows={3}
                value={tokensText}
                onChange={(e) => setTokensText(e.target.value)}
                placeholder={'platform_name=GBN Circle\nheadquarters=India, UAE & Georgia'}
                className="w-full bg-slate-900 border border-slate-800 focus:border-[#c5a059] rounded-lg px-2.5 py-2 text-slate-200 font-mono text-[11px] outline-none"
              />
            </div>
          </div>

          {/* Safety Fallback Guarantee */}
          <div className="p-3.5 rounded-xl bg-emerald-950/35 border border-emerald-700/40 flex items-start gap-2.5">
            <ShieldCheck size={16} className="text-emerald-400 shrink-0 mt-0.5" />
            <p className="text-[11px] text-emerald-200/90 leading-relaxed">
              <strong>Smart Safety Fallback Active:</strong> Keys are encrypted with AES-256-GCM in your database. Even if both keys run out of credits or no keys are entered at all, GBN Circle automatically falls back to the built-in editorial writer and custom-themed graphic banner so publishing never crashes.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-950/80 border border-red-700/80 text-red-200 flex items-start gap-2">
              <AlertCircle size={15} className="text-red-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="pt-2 border-t border-slate-800 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-lg bg-gradient-to-r from-[#c5a059] to-[#d4af37] hover:from-[#d4af37] hover:to-[#e5c158] text-black font-bold uppercase tracking-wider flex items-center gap-2 shadow disabled:opacity-50"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
              {saving ? 'Verifying & Saving...' : 'Save AI Keys'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
