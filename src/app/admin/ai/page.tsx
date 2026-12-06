'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Sparkles,
  KeyRound,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  Loader2,
  RefreshCw,
  Trash2,
  ExternalLink,
  Cpu,
  Image as ImageIcon,
  FileText,
  History,
} from 'lucide-react';
import ChangePasswordModal from '@/components/admin/ChangePasswordModal';

type ProviderId = 'gemini' | 'openai' | 'custom';

interface StoredConfig {
  provider: ProviderId;
  keyHint: string;
  textModel: string;
  imageModel: string;
  customBaseUrl?: string | null;
  updatedAt?: string;
}

interface DefaultsMap {
  [key: string]: {
    text: string[];
    image: string[];
    defaultText: string;
    defaultImage: string;
  };
}

const PROVIDERS: Array<{
  id: ProviderId;
  name: string;
  badge: string;
  description: string;
  keyPlaceholder: string;
  docsUrl: string;
  docsLabel: string;
}> = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    badge: 'Recommended',
    description:
      'Power blog writing with Gemini 2.5 Flash/Pro and native AI image generation using a single Google AI Studio API key.',
    keyPlaceholder: 'AIzaSy...',
    docsUrl: 'https://aistudio.google.com/apikey',
    docsLabel: 'Get Gemini API Key',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    badge: 'GPT + Image',
    description:
      'Use GPT-4o / GPT-4.1 for executive blog writing and GPT-Image-1 or DALL-E 3 for editorial cover images.',
    keyPlaceholder: 'sk-proj-...',
    docsUrl: 'https://platform.openai.com/api-keys',
    docsLabel: 'Get OpenAI API Key',
  },
  {
    id: 'custom',
    name: 'Custom OpenAI-Compatible',
    badge: 'Flexible',
    description:
      'Connect OpenRouter, Groq, Together, or any OpenAI-compatible API endpoint with your custom base URL and model names.',
    keyPlaceholder: 'sk-or-v1-...',
    docsUrl: 'https://openrouter.ai/keys',
    docsLabel: 'OpenRouter Keys',
  },
];

const FALLBACK_DEFAULTS: DefaultsMap = {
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

function AdminAiSetupContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const forceSetup = searchParams.get('setup') === 'true';

  const [checking, setChecking] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);

  const [existingConfig, setExistingConfig] = useState<StoredConfig | null>(null);
  const [provider, setProvider] = useState<ProviderId>('gemini');
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [customBaseUrl, setCustomBaseUrl] = useState('https://openrouter.ai/api/v1');
  const [textModel, setTextModel] = useState('gemini-3.5-flash-lite');
  const [imageModel, setImageModel] = useState('gemini-3.1-flash-image');

  const [availableTextModels, setAvailableTextModels] = useState<string[]>(
    FALLBACK_DEFAULTS.gemini.text
  );
  const [availableImageModels, setAvailableImageModels] = useState<string[]>(
    FALLBACK_DEFAULTS.gemini.image
  );

  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;

    async function loadConfig() {
      try {
        const res = await fetch('/api/admin/ai/config');
        if (res.status === 401) {
          router.push('/admin/login');
          return;
        }
        const json = await res.json();
        if (ignore) return;

        if (json.success && json.configured && json.data) {
          // If key is already configured and admin didn't explicitly open settings, redirect straight to AI Studio
          if (!forceSetup) {
            router.replace('/admin/ai/studio');
            return;
          }

          const cfg = json.data as StoredConfig;
          setExistingConfig(cfg);
          const p: ProviderId =
            cfg.provider === 'openai' || cfg.provider === 'custom'
              ? cfg.provider
              : 'gemini';
          setProvider(p);
          setTextModel(cfg.textModel || FALLBACK_DEFAULTS[p].defaultText);
          setImageModel(cfg.imageModel || FALLBACK_DEFAULTS[p].defaultImage);
          if (cfg.customBaseUrl) {
            setCustomBaseUrl(cfg.customBaseUrl);
          }
          setAvailableTextModels(
            Array.from(new Set([cfg.textModel, ...FALLBACK_DEFAULTS[p].text].filter(Boolean)))
          );
          setAvailableImageModels(
            Array.from(new Set([cfg.imageModel, ...FALLBACK_DEFAULTS[p].image].filter(Boolean)))
          );
        }
      } catch (err) {
        console.error('Failed to check AI config:', err);
      } finally {
        if (!ignore) {
          setChecking(false);
        }
      }
    }

    loadConfig();
    return () => {
      ignore = true;
    };
  }, [forceSetup, router]);

  const handleProviderSwitch = (nextProvider: ProviderId) => {
    setProvider(nextProvider);
    setErrorMsg(null);
    setSuccessMsg(null);
    const defs = FALLBACK_DEFAULTS[nextProvider];
    setAvailableTextModels(defs.text);
    setAvailableImageModels(defs.image);
    setTextModel(defs.defaultText);
    setImageModel(defs.defaultImage);
  };

  const handleTestKey = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!apiKey.trim() && !(existingConfig && existingConfig.provider === provider)) {
      setErrorMsg('Please enter your API key before verifying.');
      return;
    }

    setTesting(true);
    try {
      const res = await fetch('/api/admin/ai/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          apiKey: apiKey.trim(),
          customBaseUrl: provider === 'custom' ? customBaseUrl.trim() : null,
          testOnly: true,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setErrorMsg(json.message || 'API key verification failed.');
        return;
      }

      if (json.availableModels) {
        if (Array.isArray(json.availableModels.text) && json.availableModels.text.length > 0) {
          setAvailableTextModels(json.availableModels.text);
          if (json.availableModels.recommendedTextModel) {
            setTextModel(json.availableModels.recommendedTextModel);
          }
        }
        if (Array.isArray(json.availableModels.image) && json.availableModels.image.length > 0) {
          setAvailableImageModels(json.availableModels.image);
          if (json.availableModels.recommendedImageModel) {
            setImageModel(json.availableModels.recommendedImageModel);
          }
        }
      }

      setSuccessMsg(
        json.warning ||
          'API key verified! Live models have been loaded below. Click "Save & Launch AI Studio" to continue.'
      );
    } catch {
      setErrorMsg('Network error while verifying API key.');
    } finally {
      setTesting(false);
    }
  };

  const handleSaveAndRedirect = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!apiKey.trim() && !(existingConfig && existingConfig.provider === provider)) {
      setErrorMsg('Please enter your AI model API key to continue.');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/admin/ai/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          apiKey: apiKey.trim(),
          textModel: textModel.trim(),
          imageModel: imageModel.trim(),
          customBaseUrl: provider === 'custom' ? customBaseUrl.trim() : null,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        setErrorMsg(json.message || 'Failed to validate and save API key.');
        setSaving(false);
        return;
      }

      setSuccessMsg(
        json.message || 'API key verified and encrypted! Redirecting to AI Studio...'
      );

      // Redirect admin straight to AI Studio to generate blogs & images
      setTimeout(() => {
        router.push(json.redirectTo || '/admin/ai/studio');
      }, 650);
    } catch {
      setErrorMsg('Network error while saving AI configuration.');
      setSaving(false);
    }
  };

  const handleDisconnect = async () => {
    if (
      !confirm(
        'Remove the stored AI API key? Your chat history will remain saved, but you will need to enter a key again to generate content.'
      )
    ) {
      return;
    }

    setDisconnecting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch('/api/admin/ai/config', { method: 'DELETE' });
      const json = await res.json();
      if (json.success) {
        setExistingConfig(null);
        setApiKey('');
        setSuccessMsg('API key disconnected. You can configure a new AI key below.');
      } else {
        setErrorMsg(json.message || 'Failed to remove API key.');
      }
    } catch {
      setErrorMsg('Network error while disconnecting API key.');
    } finally {
      setDisconnecting(false);
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await fetch('/api/admin/logout', { method: 'POST' });
      router.push('/admin/login');
    } catch {
      router.push('/admin/login');
    }
  };

  const activeProviderMeta =
    PROVIDERS.find((p) => p.id === provider) || PROVIDERS[0];

  if (checking) {
    return (
      <div className="min-h-screen bg-[#070b19] text-white flex flex-col items-center justify-center gap-4">
        <div className="w-12 h-12 rounded-2xl bg-[#c5a059]/10 border border-[#c5a059]/30 flex items-center justify-center">
          <Loader2 className="w-6 h-6 text-[#c5a059] animate-spin" />
        </div>
        <p className="text-xs uppercase tracking-widest text-slate-400 font-semibold">
          Checking AI Studio Configuration...
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#070b19] text-white pt-24 pb-20 px-4 sm:px-8 max-w-7xl mx-auto">
      {/* Top Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-800 pb-6 mb-8 gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Admin Session Active
            </span>
          </div>
          <h1 className="text-3xl font-bold font-serif text-[#c5a059] mt-1 flex items-center gap-2.5">
            <Sparkles size={26} />
            AI Content Studio — Setup
          </h1>
          <p className="text-slate-400 text-xs mt-1">
            Connect your Gemini, OpenAI, or compatible AI API key to launch the blog &amp; image generation studio.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-center">
          {existingConfig && (
            <Link
              href="/admin/ai/studio"
              className="px-4 py-2 bg-[#c5a059] hover:bg-[#d4af37] text-black text-xs font-bold uppercase tracking-wider rounded-lg transition-all flex items-center gap-1.5 shadow"
            >
              <ArrowLeft size={14} />
              Back to AI Studio
            </Link>
          )}
          <button
            onClick={() => setShowChangePassword(true)}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-[#c5a059]/40 text-slate-300 hover:text-white text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 shadow-sm"
          >
            <KeyRound size={14} className="text-[#c5a059]" />
            <span>Change Password</span>
          </button>
          <button
            onClick={handleLogout}
            disabled={loggingOut}
            className="px-3.5 py-2 bg-slate-900 hover:bg-red-950/60 border border-slate-800 hover:border-red-600/50 text-slate-300 hover:text-red-300 text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 shadow-sm disabled:opacity-50"
          >
            {loggingOut ? 'Signing out...' : 'Sign Out'}
          </button>
        </div>
      </div>

      {/* Admin Module Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-800 mb-8 pb-3 overflow-x-auto">
        <Link
          href="/admin/events"
          className="px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-400 hover:text-white rounded-lg transition-colors whitespace-nowrap"
        >
          Events Management
        </Link>
        <Link
          href="/admin/members"
          className="px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-400 hover:text-white rounded-lg transition-colors whitespace-nowrap"
        >
          Approved Members
        </Link>
        <Link
          href="/admin/blogs"
          className="px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-400 hover:text-white rounded-lg transition-colors whitespace-nowrap"
        >
          Blogs CMS
        </Link>
        <div className="px-4 py-2 text-xs font-bold uppercase tracking-wider text-black bg-[#c5a059] rounded-lg shadow-md flex items-center gap-1.5 whitespace-nowrap">
          <Sparkles size={13} /> AI Studio
        </div>
        <Link
          href="/admin/inquiries"
          className="px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-400 hover:text-white rounded-lg transition-colors whitespace-nowrap"
        >
          Inquiries &amp; Leads
        </Link>
        <Link
          href="/admin/pages"
          className="px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-400 hover:text-white rounded-lg transition-colors whitespace-nowrap"
        >
          Pages Content CMS
        </Link>
      </div>

      {/* Main Two-Column Setup Card */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left: Capabilities Overview */}
        <div className="space-y-5">
          <div className="bg-gradient-to-br from-slate-900/90 to-[#0b1021] border border-[#c5a059]/30 rounded-2xl p-6 shadow-xl">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#c5a059]/15 border border-[#c5a059]/30 text-[#f3d27a] text-[10px] font-bold uppercase tracking-widest">
              <Sparkles size={11} /> What You Unlock
            </span>
            <h2 className="text-xl font-serif font-bold text-white mt-3">
              Your Private GBN Editorial AI Studio
            </h2>
            <p className="text-slate-300 text-xs leading-relaxed mt-2">
              Once you connect your AI key, you will be redirected directly into the studio with full administrative privileges:
            </p>

            <div className="mt-5 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-[#c5a059]/15 border border-[#c5a059]/30 flex items-center justify-center shrink-0 text-[#c5a059]">
                  <FileText size={16} />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-white">One-Click Blog Generation</h3>
                  <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                    Generate complete executive blog articles (title, excerpt, takeaways, and full editorial prose) and publish straight to <code className="text-[#c5a059]">/blogs</code>.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0 text-emerald-400">
                  <ImageIcon size={16} />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-white">AI Image Generation Privilege</h3>
                  <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                    Create bespoke 16:9 blog covers and editorial artwork using Gemini Image or OpenAI, permanently saved to your server.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-blue-500/15 border border-blue-500/30 flex items-center justify-center shrink-0 text-blue-400">
                  <History size={16} />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-white">Persistent Chat History</h3>
                  <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                    Every prompt, iterative blog revision, and generated visual is archived in your database so you can revisit any past session anytime.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Security Notice */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5 flex items-start gap-3">
            <ShieldCheck size={18} className="text-emerald-400 shrink-0 mt-0.5" />
            <div className="text-xs">
              <p className="font-bold text-white">Encrypted Admin-Only Storage</p>
              <p className="text-slate-400 text-[11px] mt-1 leading-relaxed">
                Your API key is encrypted server-side using AES-256-GCM before being saved to MariaDB. It is strictly restricted to authenticated admin sessions and never sent to browsers or public pages.
              </p>
            </div>
          </div>
        </div>

        {/* Right: Provider & API Key Setup Form */}
        <div className="lg:col-span-2 bg-slate-900/70 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-xl">
          {existingConfig && (
            <div className="mb-6 p-4 rounded-xl bg-emerald-950/60 border border-emerald-700/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <CheckCircle2 size={18} className="text-emerald-400 shrink-0" />
                <div className="text-xs">
                  <p className="font-bold text-emerald-200">
                    Connected to {existingConfig.provider.toUpperCase()} ({existingConfig.keyHint})
                  </p>
                  <p className="text-emerald-300/80 text-[11px]">
                    Text: {existingConfig.textModel} &bull; Image: {existingConfig.imageModel}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDisconnect}
                disabled={disconnecting}
                className="px-3 py-1.5 rounded-lg bg-red-950/80 hover:bg-red-900 border border-red-700/60 text-red-200 text-xs font-semibold flex items-center gap-1.5 self-start sm:self-center transition disabled:opacity-50"
              >
                <Trash2 size={13} />
                {disconnecting ? 'Removing...' : 'Disconnect Key'}
              </button>
            </div>
          )}

          <form onSubmit={handleSaveAndRedirect} className="space-y-6">
            {/* Step 1: Provider Selection */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#c5a059] mb-3">
                1. Choose AI Provider
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {PROVIDERS.map((item) => {
                  const selected = provider === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleProviderSwitch(item.id)}
                      className={`text-left p-4 rounded-xl border transition-all ${
                        selected
                          ? 'bg-[#c5a059]/12 border-[#c5a059] shadow-lg ring-1 ring-[#c5a059]/40'
                          : 'bg-slate-950/80 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="font-bold text-sm text-white">{item.name}</span>
                        <span
                          className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded ${
                            selected
                              ? 'bg-[#c5a059] text-black'
                              : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {item.badge}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        {item.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Base URL (only for custom provider) */}
            {provider === 'custom' && (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-2">
                  Custom API Base URL *
                </label>
                <input
                  type="url"
                  required
                  value={customBaseUrl}
                  onChange={(e) => setCustomBaseUrl(e.target.value)}
                  placeholder="https://openrouter.ai/api/v1"
                  className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-xl px-4 py-3 text-sm text-white placeholder-slate-500 outline-none font-mono"
                />
              </div>
            )}

            {/* Step 2: API Key Input */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-bold uppercase tracking-wider text-[#c5a059]">
                  2. Enter {activeProviderMeta.name} API Key{' '}
                  {existingConfig && existingConfig.provider === provider ? '(Leave blank to keep current key)' : '*'}
                </label>
                <a
                  href={activeProviderMeta.docsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] text-[#c5a059] hover:text-[#f3d27a] font-semibold inline-flex items-center gap-1 transition"
                >
                  {activeProviderMeta.docsLabel} <ExternalLink size={11} />
                </a>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <KeyRound
                    size={15}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500"
                  />
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={
                      existingConfig && existingConfig.provider === provider
                        ? `Current saved key: ${existingConfig.keyHint} (paste new key to replace)`
                        : activeProviderMeta.keyPlaceholder
                    }
                    autoComplete="off"
                    className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-xl pl-10 pr-11 py-3 text-sm text-white placeholder-slate-500 outline-none font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1"
                    title={showKey ? 'Hide key' : 'Show key'}
                  >
                    {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleTestKey}
                  disabled={testing || saving}
                  className="px-4 py-3 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-semibold text-xs rounded-xl transition flex items-center justify-center gap-2 shrink-0 disabled:opacity-50"
                >
                  {testing ? (
                    <Loader2 size={14} className="animate-spin text-[#c5a059]" />
                  ) : (
                    <RefreshCw size={14} className="text-[#c5a059]" />
                  )}
                  Verify &amp; Fetch Models
                </button>
              </div>
            </div>

            {/* Step 3: Model Preferences */}
            <div className="bg-slate-950/70 border border-slate-800/90 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
                <Cpu size={14} className="text-[#c5a059]" />
                3. Model Selection (Auto-Configured)
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1.5">
                    Blog &amp; Chat Text Model
                  </label>
                  <select
                    value={availableTextModels.includes(textModel) ? textModel : '__custom__'}
                    onChange={(e) => {
                      if (e.target.value !== '__custom__') {
                        setTextModel(e.target.value);
                      }
                    }}
                    className="w-full bg-slate-900 border border-slate-800 focus:border-[#c5a059] rounded-lg px-3 py-2.5 text-xs text-white outline-none mb-2"
                  >
                    {availableTextModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                    <option value="__custom__">Custom model ID...</option>
                  </select>
                  <input
                    type="text"
                    value={textModel}
                    onChange={(e) => setTextModel(e.target.value)}
                    placeholder="e.g. gemini-2.5-flash"
                    className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-lg px-3 py-2 text-xs text-slate-200 font-mono outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1.5">
                    AI Image Generation Model
                  </label>
                  <select
                    value={availableImageModels.includes(imageModel) ? imageModel : '__custom__'}
                    onChange={(e) => {
                      if (e.target.value !== '__custom__') {
                        setImageModel(e.target.value);
                      }
                    }}
                    className="w-full bg-slate-900 border border-slate-800 focus:border-[#c5a059] rounded-lg px-3 py-2.5 text-xs text-white outline-none mb-2"
                  >
                    {availableImageModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                    <option value="__custom__">Custom model ID...</option>
                  </select>
                  <input
                    type="text"
                    value={imageModel}
                    onChange={(e) => setImageModel(e.target.value)}
                    placeholder="e.g. gemini-2.5-flash-image"
                    className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-lg px-3 py-2 text-xs text-slate-200 font-mono outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Feedback Alerts */}
            {errorMsg && (
              <div className="p-3.5 rounded-xl bg-red-950/80 border border-red-700/80 text-red-200 text-xs flex items-start gap-2.5">
                <AlertCircle size={16} className="text-red-400 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {successMsg && (
              <div className="p-3.5 rounded-xl bg-emerald-950/80 border border-emerald-700/80 text-emerald-200 text-xs flex items-start gap-2.5">
                <CheckCircle2 size={16} className="text-emerald-400 shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}

            {/* Primary Action Button */}
            <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-slate-800">
              <p className="text-[11px] text-slate-400">
                Upon saving, you will be automatically redirected to the AI Blog &amp; Image Studio.
              </p>
              <button
                type="submit"
                disabled={saving || testing}
                className="w-full sm:w-auto px-7 py-3.5 bg-gradient-to-r from-[#c5a059] to-[#d4af37] hover:from-[#d4af37] hover:to-[#e5c158] text-black font-bold text-xs uppercase tracking-widest rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {saving ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    Verifying &amp; Redirecting...
                  </>
                ) : (
                  <>
                    Save API Key &amp; Launch AI Studio
                    <ArrowRight size={15} />
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>

      <ChangePasswordModal
        isOpen={showChangePassword}
        onClose={() => setShowChangePassword(false)}
      />
    </div>
  );
}

export default function AdminAiSetupPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#070b19] text-white flex items-center justify-center">
          <Loader2 className="w-8 h-8 text-[#c5a059] animate-spin" />
        </div>
      }
    >
      <AdminAiSetupContent />
    </Suspense>
  );
}
