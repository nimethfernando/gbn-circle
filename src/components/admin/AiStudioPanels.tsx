'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Zap,
  HelpCircle,
  CalendarClock,
  BookOpen,
  Sparkles,
  Loader2,
  CheckCircle2,
  ExternalLink,
  Eye,
  Edit3,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  ChevronDown,
  ChevronUp,
  Play,
  Star,
  Globe,
  EyeOff,
  Search,
  RefreshCw,
  Clock,
  Tag,
  Check,
  AlertCircle,
  PauseCircle,
  Newspaper,
} from 'lucide-react';
import {
  BlogEditorDraft,
  EDITOR_BLOG_CATEGORIES,
} from '@/components/admin/BlogPreviewEditorModal';

const TOPIC_SUGGESTIONS = [
  'India-UAE Cross-Border Trade Opportunities for Mid-Market Exporters',
  'Why Tbilisi and Georgia Are Becoming Europe’s Frictionless Tax & Logistics Gateway',
  'How Vetted Peer Masterminds Help Founders Scale Past 100 Crore Turnover',
  'Family Office Direct Co-Investments: What Institutional Capital Looks For',
  'Architecting Resilient Cross-Border Supply Chains in Volatile Markets',
  'Building Defensible B2B Relationship Equity in Competitive Global Industries',
];

const QA_SUBJECT_PRESETS = [
  'Joining a High-Trust Global Business Network',
  'Expanding an Indian Business into Dubai & GCC',
  'Setting Up Distribution in Georgia & Europe',
  'Raising Capital from Family Offices',
  'Cross-Border Joint Ventures & Partner Vetting',
  'Executive Governance for Scaling Founders',
];

interface PublishedResultCard {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  takeaways: string[];
  tags: string[];
  image: string;
  category: string;
  readTime: string;
  authorName: string;
  authorRole: string;
  published: boolean;
  featured: boolean;
  meta?: {
    providerUsed?: string;
    modelUsed?: string;
    imageModelUsed?: string;
    usedFallbackWriter?: boolean;
    recentCheckedCount?: number;
  };
}

interface QaItem {
  id: string;
  question: string;
  shortAnswer: string;
  detailedAnswer: string;
}

interface ScheduledPostItem {
  id: string;
  topic: string;
  instructions: string | null;
  category: string;
  autoPublish: boolean;
  scheduledFor: string;
  status: string;
  publishedBlogId: string | null;
  errorMessage: string | null;
}

interface ScheduleConfigState {
  enabled: boolean;
  mode: 'interval' | 'daily';
  intervalHours: number;
  intervalMinutes?: number;
  dailyTimes: string;
  timezoneOffsetMin: number;
  defaultCategory: string;
  autoPublish: boolean;
  topicPool: string[];
  lastRunAt: string | null;
  nextRunAt: string | null;
}

interface LibraryBlogItem {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  takeaways: string | null;
  tags: string | null;
  image: string;
  category: string;
  readTime: string;
  authorName: string;
  authorRole: string;
  published: boolean;
  featured: boolean;
  createdAt: string;
}

const PROGRESS_STEPS_PUBLISH = [
  'Checking your last 20 published posts to prevent duplicate headlines or angles...',
  'Extracting core subject & writing human-sounding executive article...',
  'Stripping robotic markdown (**stars**, backticks) & creating SEO tags + clean link...',
  'Generating bespoke text-free widescreen cover artwork & saving to MariaDB...',
  'Publishing finished article live to /blogs...',
];

const PROGRESS_STEPS_DRAFT = [
  'Checking your last 20 published posts to prevent duplicate headlines or angles...',
  'Extracting core subject & writing human-sounding executive article...',
  'Stripping robotic markdown & preparing clean SEO link + takeaways...',
  'Generating bespoke text-free widescreen cover artwork...',
  'Opening Live Visitor Preview & Editor...',
];

/* ============================================================================
 * 1. FAST 1-CLICK AI BLOG PUBLISHER PANEL
 * ========================================================================== */
export function QuickPublishPanel({
  onOpenEditor,
  onNotify,
  onLibraryChanged,
}: {
  onOpenEditor: (draft: BlogEditorDraft, initialTab?: 'edit' | 'preview') => void;
  onNotify: (type: 'success' | 'error' | 'warning', text: string) => void;
  onLibraryChanged: () => void;
}) {
  const [topic, setTopic] = useState('');
  const [instructions, setInstructions] = useState('');
  const [category, setCategory] = useState('Auto');
  const [publishMode, setPublishMode] = useState<'publish' | 'draft'>('publish');
  const [running, setRunning] = useState(false);
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [lastResult, setLastResult] = useState<PublishedResultCard | null>(null);

  const steps =
    publishMode === 'publish' ? PROGRESS_STEPS_PUBLISH : PROGRESS_STEPS_DRAFT;

  const runQuickGenerate = async (overrideTopic?: string, overrideMode?: 'publish' | 'draft') => {
    const cleanTopic = (overrideTopic ?? topic).trim();
    const targetMode = overrideMode ?? publishMode;
    if (!cleanTopic || running) return;

    setRunning(true);
    setActiveStepIdx(0);
    setLastResult(null);

    const stepInterval = setInterval(() => {
      setActiveStepIdx((prev) => (prev < 4 ? prev + 1 : 4));
    }, 2200);

    try {
      const res = await fetch('/api/admin/ai/quick-publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: cleanTopic,
          instructions: instructions.trim() || undefined,
          category,
          publishNow: targetMode === 'publish',
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        onNotify('error', json.message || 'Could not generate blog article.');
        return;
      }

      setActiveStepIdx(4);

      if (targetMode === 'draft' && json.draft) {
        onNotify('success', 'Draft ready! Previewing exact visitor layout now.');
        onOpenEditor(
          {
            title: json.draft.title,
            slug: json.draft.slug,
            excerpt: json.draft.excerpt,
            content: json.draft.content,
            takeawaysText: (json.draft.takeaways || []).join('\n'),
            tagsText: (json.draft.tags || []).join(', '),
            faqItems: Array.isArray(json.draft.faqItems) ? json.draft.faqItems : undefined,
            category: json.draft.category || 'Networking & Trust',
            readTime: json.draft.readTime || '5 min read',
            authorName: json.draft.authorName || 'GBN Executive Board',
            authorRole: json.draft.authorRole || 'Global Business Network Leadership',
            image: json.draft.image || '',
            imagePrompt: json.draft.imagePrompt || '',
            published: true,
            featured: false,
          },
          'preview'
        );
      } else if (json.blog) {
        let parsedTakeaways: string[] = [];
        try {
          parsedTakeaways = json.blog.takeaways ? JSON.parse(json.blog.takeaways) : [];
        } catch {
          parsedTakeaways = [];
        }
        let parsedTags: string[] = [];
        try {
          parsedTags = json.blog.tags ? JSON.parse(json.blog.tags) : [];
        } catch {
          parsedTags = [];
        }

        setLastResult({
          id: json.blog.id,
          title: json.blog.title,
          slug: json.blog.slug,
          excerpt: json.blog.excerpt,
          content: json.blog.content,
          takeaways: parsedTakeaways,
          tags: parsedTags,
          image: json.blog.image,
          category: json.blog.category,
          readTime: json.blog.readTime,
          authorName: json.blog.authorName,
          authorRole: json.blog.authorRole,
          published: json.blog.published,
          featured: json.blog.featured,
          meta: json.meta,
        });
        setTopic('');
        setInstructions('');
        onNotify('success', json.message || `"${json.blog.title}" published live!`);
        onLibraryChanged();
      }
    } catch {
      onNotify('error', 'Network error while generating article.');
    } finally {
      clearInterval(stepInterval);
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Main One-Box 1-Click Generator Card */}
      <div className="bg-gradient-to-br from-slate-900/95 via-[#0b1021] to-slate-950 border border-[#c5a059]/35 rounded-2xl p-6 sm:p-8 shadow-2xl">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#c5a059]/15 border border-[#c5a059]/40 text-[#f3d27a] text-[10px] font-bold uppercase tracking-widest">
              <Zap size={11} /> Fast 1-Click AI Blog Publisher
            </span>
            <h2 className="text-2xl sm:text-3xl font-serif font-bold text-white mt-2">
              Type a Topic, Press Enter &mdash; Go Live in Seconds
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-2xl">
              Type a subject or even a casual sentence like &ldquo;Write a blog about India-UAE trade&rdquo;. Duplicate checking, human-style cleanup, SEO tags, clean URLs, and bespoke widescreen cover artwork happen automatically.
            </p>
          </div>

          <div className="inline-flex p-1 rounded-xl bg-slate-950 border border-slate-800 text-xs shrink-0">
            <button
              type="button"
              onClick={() => setPublishMode('publish')}
              className={`px-3 py-1.5 rounded-lg font-bold transition ${
                publishMode === 'publish'
                  ? 'bg-[#c5a059] text-black shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Publish Live Immediately
            </button>
            <button
              type="button"
              onClick={() => setPublishMode('draft')}
              className={`px-3 py-1.5 rounded-lg font-bold transition ${
                publishMode === 'draft'
                  ? 'bg-emerald-500 text-black shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Draft &amp; Preview First
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runQuickGenerate();
          }}
          className="space-y-4"
        >
          {/* Primary Single-Box Topic Input (Enter immediately triggers!) */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1 relative">
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                disabled={running}
                placeholder='Enter any topic or casual sentence (e.g. "Write a blog about scaling manufacturing exports to Dubai") — press Enter...'
                className="w-full bg-slate-950 border-2 border-slate-800 focus:border-[#c5a059] rounded-xl px-4 py-3.5 text-sm text-white placeholder-slate-500 outline-none transition shadow-inner disabled:opacity-60"
              />
            </div>
            <button
              type="submit"
              disabled={running || !topic.trim()}
              className="px-6 py-3.5 bg-gradient-to-r from-[#c5a059] to-[#d4af37] hover:from-[#d4af37] hover:to-[#e5c158] text-black font-bold text-xs uppercase tracking-wider rounded-xl shadow-lg transition flex items-center justify-center gap-2 shrink-0 disabled:opacity-40"
            >
              {running ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Generating...
                </>
              ) : publishMode === 'publish' ? (
                <>
                  <Zap size={15} />
                  Generate &amp; Publish Blog
                </>
              ) : (
                <>
                  <Eye size={15} />
                  Generate &amp; Preview
                </>
              )}
            </button>
          </div>

          {/* Optional Instruction Box + Category Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-9">
              <input
                type="text"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                disabled={running}
                placeholder="Optional editorial angle or instructions (e.g. Focus on tax advantages for Indian founders, keep tone practical...)"
                className="w-full bg-slate-950/80 border border-slate-800 focus:border-[#c5a059] rounded-xl px-3.5 py-2.5 text-xs text-slate-200 placeholder-slate-500 outline-none"
              />
            </div>
            <div className="sm:col-span-3">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                disabled={running}
                className="w-full bg-slate-950/80 border border-slate-800 focus:border-[#c5a059] rounded-xl px-3 py-2.5 text-xs text-slate-200 outline-none"
              >
                <option value="Auto">Category: Auto-Detect</option>
                {EDITOR_BLOG_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </form>

        {/* Ready-Made Clickable Topic Suggestions */}
        <div className="mt-5 pt-5 border-t border-slate-800/80">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2.5">
            Quick Topic Suggestions (Click to Fill):
          </p>
          <div className="flex flex-wrap gap-2">
            {TOPIC_SUGGESTIONS.map((s, idx) => (
              <button
                key={idx}
                type="button"
                disabled={running}
                onClick={() => setTopic(s)}
                className="px-3 py-1.5 rounded-lg bg-slate-950/90 hover:bg-[#c5a059]/15 border border-slate-800 hover:border-[#c5a059]/60 text-[11px] text-slate-300 hover:text-[#f3d27a] transition text-left"
              >
                + {s}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Live Step-by-Step Progress Indicator */}
      {running && (
        <div className="bg-[#0b1021] border border-[#c5a059]/50 rounded-2xl p-6 shadow-xl space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#f3d27a] flex items-center gap-2">
              <Loader2 size={16} className="animate-spin text-[#c5a059]" />
              Preparing Your Illustrated Executive Article...
            </h3>
            <span className="text-[11px] text-slate-400 font-mono">
              Step {activeStepIdx + 1} / {steps.length}
            </span>
          </div>
          <div className="space-y-2.5">
            {steps.map((label, idx) => {
              const isDone = idx < activeStepIdx;
              const isCurrent = idx === activeStepIdx;
              return (
                <div
                  key={idx}
                  className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl border text-xs transition-all ${
                    isCurrent
                      ? 'bg-[#c5a059]/15 border-[#c5a059]/60 text-white font-semibold'
                      : isDone
                        ? 'bg-emerald-950/40 border-emerald-700/40 text-emerald-300'
                        : 'bg-slate-950/50 border-slate-800/70 text-slate-500'
                  }`}
                >
                  {isDone ? (
                    <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
                  ) : isCurrent ? (
                    <Loader2 size={15} className="animate-spin text-[#c5a059] shrink-0" />
                  ) : (
                    <span className="w-3.5 h-3.5 rounded-full border border-slate-700 shrink-0" />
                  )}
                  <span>{label}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Finished Published Result Card */}
      {lastResult && !running && (
        <div className="bg-[#0b1021] border border-emerald-600/50 rounded-2xl overflow-hidden shadow-2xl">
          <div className="grid grid-cols-1 lg:grid-cols-12">
            <div className="lg:col-span-5 relative min-h-[240px] bg-slate-950">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={lastResult.image}
                alt={lastResult.title}
                className="w-full h-full object-cover"
              />
              <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-emerald-600 text-white text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 shadow">
                <CheckCircle2 size={11} /> Live on /blogs
              </span>
            </div>
            <div className="lg:col-span-7 p-6 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="px-2 py-0.5 rounded bg-[#c5a059] text-black font-bold uppercase text-[10px]">
                    {lastResult.category}
                  </span>
                  <span className="text-slate-400 flex items-center gap-1">
                    <Clock size={11} className="text-[#c5a059]" /> {lastResult.readTime}
                  </span>
                  {lastResult.meta?.providerUsed && (
                    <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[10px]">
                      Writer: {lastResult.meta.providerUsed}
                    </span>
                  )}
                  {lastResult.meta?.imageModelUsed && (
                    <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[10px]">
                      Cover: {lastResult.meta.imageModelUsed}
                    </span>
                  )}
                </div>

                <h3 className="text-xl sm:text-2xl font-serif font-bold text-white leading-snug">
                  {lastResult.title}
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  {lastResult.excerpt}
                </p>

                {lastResult.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {lastResult.tags.map((t, i) => (
                      <span
                        key={i}
                        className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-slate-300 text-[10px] flex items-center gap-1"
                      >
                        <Tag size={9} className="text-[#c5a059]" /> {t}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
                <span className="text-[11px] font-mono text-slate-400">
                  /blogs/{lastResult.slug}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenEditor(
                        {
                          blogId: lastResult.id,
                          title: lastResult.title,
                          slug: lastResult.slug,
                          excerpt: lastResult.excerpt,
                          content: lastResult.content,
                          takeawaysText: lastResult.takeaways.join('\n'),
                          tagsText: lastResult.tags.join(', '),
                          category: lastResult.category,
                          readTime: lastResult.readTime,
                          authorName: lastResult.authorName,
                          authorRole: lastResult.authorRole,
                          image: lastResult.image,
                          imagePrompt: '',
                          published: lastResult.published,
                          featured: lastResult.featured,
                        },
                        'preview'
                      )
                    }
                    className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold flex items-center gap-1.5 transition"
                  >
                    <Edit3 size={13} className="text-[#c5a059]" /> Edit &amp; Preview
                  </button>
                  <Link
                    href={`/blogs/${lastResult.slug}`}
                    target="_blank"
                    className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow transition"
                  >
                    Open Article Page <ExternalLink size={12} />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 2. AI Q&A STUDIO (OPTION B: Q&A TO BLOG BUILDER)
 * ========================================================================== */
export function QaBuilderPanel({
  onOpenEditor,
  onNotify,
  onLibraryChanged,
}: {
  onOpenEditor: (draft: BlogEditorDraft, initialTab?: 'edit' | 'preview') => void;
  onNotify: (type: 'success' | 'error' | 'warning', text: string) => void;
  onLibraryChanged: () => void;
}) {
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('Auto');
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [questions, setQuestions] = useState<QaItem[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [queue, setQueue] = useState<QaItem[]>([]);
  const [buildingMode, setBuildingMode] = useState<'publish' | 'preview' | null>(null);

  const handleGenerateQuestions = async (overrideSubject?: string) => {
    const clean = (overrideSubject ?? subject).trim();
    if (!clean || loadingQuestions) return;
    setSubject(clean);
    setLoadingQuestions(true);
    try {
      const res = await fetch('/api/admin/ai/qa/questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject: clean }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        onNotify('error', json.message || 'Failed to generate questions.');
        return;
      }
      const list = (json.questions || []) as QaItem[];
      setQuestions(list);
      if (list[0]) setExpandedId(list[0].id);
      onNotify('success', `Generated ${list.length} real-world Q&As on "${json.subject}"!`);
    } catch {
      onNotify('error', 'Network error while generating Q&As.');
    } finally {
      setLoadingQuestions(false);
    }
  };

  const toggleInQueue = (item: QaItem) => {
    setQueue((prev) => {
      if (prev.some((q) => q.id === item.id)) {
        return prev.filter((q) => q.id !== item.id);
      }
      return [...prev, item];
    });
  };

  const moveQueueItem = (index: number, delta: -1 | 1) => {
    setQueue((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const handleBuildGuide = async (publishNow: boolean) => {
    if (queue.length === 0 || buildingMode) return;
    setBuildingMode(publishNow ? 'publish' : 'preview');
    try {
      const res = await fetch('/api/admin/ai/qa/build', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: subject || queue[0].question,
          items: queue,
          category,
          publishNow,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        onNotify('error', json.message || 'Could not build Q&A guide.');
        return;
      }

      if (publishNow && json.blog) {
        onNotify('success', json.message || `Q&A Guide "${json.blog.title}" is now LIVE!`);
        setQueue([]);
        onLibraryChanged();
      } else if (json.draft) {
        onNotify('success', 'Q&A guide ready in the Live Visitor Preview Editor!');
        onOpenEditor(
          {
            title: json.draft.title,
            slug: json.draft.slug,
            excerpt: json.draft.excerpt,
            content: json.draft.content,
            takeawaysText: (json.draft.takeaways || []).join('\n'),
            tagsText: (json.draft.tags || []).join(', '),
            faqItems: Array.isArray(json.draft.faqItems) ? json.draft.faqItems : undefined,
            category: json.draft.category || 'Networking & Trust',
            readTime: json.draft.readTime || '6 min read',
            authorName: json.draft.authorName || 'GBN Executive Board',
            authorRole: json.draft.authorRole || 'Global Business Network Leadership',
            image: json.draft.image || '',
            imagePrompt: json.draft.imagePrompt || '',
            published: true,
            featured: false,
          },
          'preview'
        );
      }
    } catch {
      onNotify('error', 'Network error while compiling Q&A guide.');
    } finally {
      setBuildingMode(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Step 1: Subject Picker & 6-Question Generator */}
      <div className="bg-[#0b1021] border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
        <div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-500/15 border border-blue-500/35 text-blue-300 text-[10px] font-bold uppercase tracking-widest">
            <HelpCircle size={11} /> AI Q&amp;A to Blog Builder
          </span>
          <h2 className="text-xl sm:text-2xl font-serif font-bold text-white mt-2">
            Turn Real Customer &amp; Executive Questions into Polished Guides
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Pick a subject to generate 6 commonly searched questions with short &amp; detailed answers, queue your favorites, reorder them, and publish or preview.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleGenerateQuestions();
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Enter any subject (e.g. Expanding a Business from India to UAE, Family Office Co-Investment)..."
            className="flex-1 bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-xl px-4 py-3 text-xs sm:text-sm text-white placeholder-slate-500 outline-none"
          />
          <button
            type="submit"
            disabled={loadingQuestions || !subject.trim()}
            className="px-5 py-3 bg-gradient-to-r from-[#c5a059] to-[#d4af37] hover:from-[#d4af37] hover:to-[#e5c158] text-black font-bold text-xs uppercase tracking-wider rounded-xl shadow flex items-center justify-center gap-2 shrink-0 disabled:opacity-40"
          >
            {loadingQuestions ? (
              <>
                <Loader2 size={15} className="animate-spin" />
                Generating 6 Questions...
              </>
            ) : (
              <>
                <Sparkles size={15} />
                Generate 6 Questions
              </>
            )}
          </button>
        </form>

        <div className="flex flex-wrap gap-2">
          {QA_SUBJECT_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => handleGenerateQuestions(preset)}
              disabled={loadingQuestions}
              className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-blue-950/50 border border-slate-800 hover:border-blue-500/50 text-[11px] text-slate-300 hover:text-blue-200 transition"
            >
              {preset}
            </button>
          ))}
        </div>
      </div>

      {/* Step 2 & 3 Split Workspace: Generated 6 Questions + Reorderable Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: 6 Generated Questions with Short & Detailed Previews */}
        <div className="lg:col-span-7 bg-[#0b1021] border border-slate-800 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-white">
              1. Review Questions &amp; Answer Previews ({questions.length})
            </h3>
            {questions.length > 0 && (
              <button
                type="button"
                onClick={() => setQueue(questions)}
                className="text-[11px] text-[#c5a059] hover:text-[#f3d27a] font-semibold"
              >
                + Add All 6 to Queue
              </button>
            )}
          </div>

          {questions.length === 0 ? (
            <div className="py-14 text-center text-slate-500 text-xs">
              <HelpCircle size={32} className="mx-auto mb-2.5 text-slate-600" />
              Choose a help topic above or type a subject and click{' '}
              <strong className="text-slate-300">Generate 6 Questions</strong>.
            </div>
          ) : (
            <div className="space-y-2.5">
              {questions.map((item, idx) => {
                const isExpanded = expandedId === item.id;
                const isQueued = queue.some((q) => q.id === item.id);
                return (
                  <div
                    key={item.id}
                    className={`rounded-xl border transition ${
                      isQueued
                        ? 'bg-[#c5a059]/8 border-[#c5a059]/50'
                        : 'bg-slate-950/75 border-slate-800'
                    }`}
                  >
                    <div className="p-3.5 flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : item.id)}
                        className="flex-1 text-left flex items-start gap-2.5"
                      >
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-[#c5a059] mt-0.5 shrink-0">
                          Q{idx + 1}
                        </span>
                        <span className="text-xs sm:text-sm font-semibold text-white leading-snug">
                          {item.question}
                        </span>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleInQueue(item)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition ${
                            isQueued
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-800 hover:bg-[#c5a059] text-slate-200 hover:text-black'
                          }`}
                        >
                          {isQueued ? (
                            <>
                              <Check size={11} /> Added
                            </>
                          ) : (
                            <>
                              <Plus size={11} /> Add
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : item.id)}
                          className="p-1 text-slate-400 hover:text-white"
                        >
                          {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="px-4 pb-4 pt-1 border-t border-slate-800/70 space-y-2.5 text-xs">
                        <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-800">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 block mb-1">
                            Short Answer
                          </span>
                          <p className="text-slate-200 leading-relaxed">{item.shortAnswer}</p>
                        </div>
                        <div className="p-3 rounded-lg bg-slate-900/60 border border-slate-800">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#c5a059] block mb-1">
                            Detailed Executive Answer
                          </span>
                          <p className="text-slate-300 leading-relaxed whitespace-pre-line">
                            {item.detailedAnswer}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Selected Q&A Guide Queue (Reorder Up/Down + Publish or Preview) */}
        <div className="lg:col-span-5 bg-[#0b1021] border border-[#c5a059]/35 rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-[#f3d27a]">
                2. Your Guide Queue ({queue.length})
              </h3>
              {queue.length > 0 && (
                <button
                  type="button"
                  onClick={() => setQueue([])}
                  className="text-[11px] text-slate-400 hover:text-red-400"
                >
                  Clear Queue
                </button>
              )}
            </div>

            {queue.length === 0 ? (
              <div className="py-12 text-center text-slate-500 text-xs">
                Click <strong className="text-slate-300">+ Add</strong> on your favorite questions to assemble a custom Q&amp;A guide and reorder them here.
              </div>
            ) : (
              <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                {queue.map((item, idx) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-start justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold text-[#c5a059]">
                        Section #{idx + 1}
                      </span>
                      <p className="text-xs font-semibold text-white line-clamp-2 mt-0.5">
                        {item.question}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveQueueItem(idx, -1)}
                        className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 disabled:opacity-30"
                        title="Move up"
                      >
                        <ArrowUp size={12} />
                      </button>
                      <button
                        type="button"
                        disabled={idx === queue.length - 1}
                        onClick={() => moveQueueItem(idx, 1)}
                        className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 disabled:opacity-30"
                        title="Move down"
                      >
                        <ArrowDown size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleInQueue(item)}
                        className="p-1 rounded bg-slate-900 hover:bg-red-950 text-slate-400 hover:text-red-400"
                        title="Remove"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-800 space-y-3">
            <div>
              <label className="block text-[11px] text-slate-400 font-semibold mb-1">
                Target Blog Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white outline-none"
              >
                <option value="Auto">Category: Auto-Detect</option>
                {EDITOR_BLOG_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={queue.length === 0 || buildingMode !== null}
                onClick={() => handleBuildGuide(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-[#c5a059]/40 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition disabled:opacity-40"
              >
                {buildingMode === 'preview' ? (
                  <Loader2 size={14} className="animate-spin text-[#c5a059]" />
                ) : (
                  <Eye size={14} className="text-[#c5a059]" />
                )}
                Preview in Editor
              </button>

              <button
                type="button"
                disabled={queue.length === 0 || buildingMode !== null}
                onClick={() => handleBuildGuide(true)}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#c5a059] to-[#d4af37] hover:from-[#d4af37] hover:to-[#e5c158] text-black font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 shadow transition disabled:opacity-40"
              >
                {buildingMode === 'publish' ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Globe size={14} />
                )}
                Publish Live
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. AUTO-POST SCHEDULER PANEL
 * ========================================================================== */
export function AutoSchedulerPanel({
  onNotify,
  onLibraryChanged,
}: {
  onNotify: (type: 'success' | 'error' | 'warning', text: string) => void;
  onLibraryChanged: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [savingCfg, setSavingCfg] = useState(false);
  const [runningDue, setRunningDue] = useState(false);
  const [runningPostId, setRunningPostId] = useState<string | null>(null);
  const [addingQueue, setAddingQueue] = useState(false);

  const [cfg, setCfg] = useState<ScheduleConfigState>({
    enabled: false,
    mode: 'interval',
    intervalHours: 24,
    intervalMinutes: 1440,
    dailyTimes: '09:00',
    timezoneOffsetMin: 330,
    defaultCategory: 'Auto',
    autoPublish: true,
    topicPool: [],
    lastRunAt: null,
    nextRunAt: null,
  });
  const [topicPoolText, setTopicPoolText] = useState('');
  const [queue, setQueue] = useState<ScheduledPostItem[]>([]);

  // New queued item state
  const [newTopic, setNewTopic] = useState('');
  const [newInstructions, setNewInstructions] = useState('');
  const [newCategory, setNewCategory] = useState('Auto');
  const [newAutoPublish, setNewAutoPublish] = useState(true);
  const [newScheduledFor, setNewScheduledFor] = useState(() => {
    const dt = new Date(Date.now() + 2 * 3600_000);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  });

  const loadScheduler = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/ai/scheduler');
      const json = await res.json();
      if (json.success && json.config) {
        setCfg(json.config);
        setTopicPoolText((json.config.topicPool || []).join('\n'));
        setQueue(json.queue || []);
      }
    } catch {
      onNotify('error', 'Failed to load Auto-Post Scheduler.');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    let ignore = false;
    async function init() {
      try {
        const res = await fetch('/api/admin/ai/scheduler');
        const json = await res.json();
        if (!ignore && json.success && json.config) {
          setCfg(json.config);
          setTopicPoolText((json.config.topicPool || []).join('\n'));
          setQueue(json.queue || []);
        }
      } catch {
        if (!ignore) onNotify('error', 'Failed to load Auto-Post Scheduler.');
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    init();
    return () => {
      ignore = true;
    };
  }, [onNotify]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCfg(true);
    try {
      const res = await fetch('/api/admin/ai/scheduler', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...cfg,
          topicPool: topicPoolText
            .split('\n')
            .map((t) => t.trim())
            .filter(Boolean),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        onNotify('error', json.message || 'Could not save schedule.');
        return;
      }
      setCfg(json.config);
      onNotify('success', json.message || 'Auto-Post Schedule saved!');
    } catch {
      onNotify('error', 'Network error while saving schedule.');
    } finally {
      setSavingCfg(false);
    }
  };

  const handleAddQueuedPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTopic.trim() || addingQueue) return;
    setAddingQueue(true);
    try {
      const res = await fetch('/api/admin/ai/scheduler', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: newTopic.trim(),
          instructions: newInstructions.trim() || undefined,
          category: newCategory,
          autoPublish: newAutoPublish,
          scheduledFor: new Date(newScheduledFor).toISOString(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        onNotify('error', json.message || 'Could not add to schedule queue.');
        return;
      }
      setNewTopic('');
      setNewInstructions('');
      onNotify('success', json.message || 'Topic added to future schedule queue!');
      await loadScheduler();
    } catch {
      onNotify('error', 'Network error while queuing scheduled post.');
    } finally {
      setAddingQueue(false);
    }
  };

  const handleRunDueNow = async () => {
    setRunningDue(true);
    try {
      const res = await fetch('/api/admin/ai/scheduler', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'run_due' }),
      });
      const json = await res.json();
      onNotify(json.processedCount > 0 ? 'success' : 'warning', json.message || 'Checked queue.');
      await loadScheduler();
      if (json.processedCount > 0) onLibraryChanged();
    } catch {
      onNotify('error', 'Failed to run scheduled posts.');
    } finally {
      setRunningDue(false);
    }
  };

  const handleRunSpecific = async (postId: string) => {
    setRunningPostId(postId);
    try {
      const res = await fetch('/api/admin/ai/scheduler', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'run_now', postId }),
      });
      const json = await res.json();
      if (json.processedCount > 0) {
        onNotify('success', json.message || 'Scheduled post published now!');
        onLibraryChanged();
      } else {
        onNotify('error', json.message || 'Could not run this scheduled item.');
      }
      await loadScheduler();
    } catch {
      onNotify('error', 'Network error while running queued post.');
    } finally {
      setRunningPostId(null);
    }
  };

  const handleDeleteQueued = async (id: string) => {
    try {
      await fetch(`/api/admin/ai/scheduler/${id}`, { method: 'DELETE' });
      setQueue((prev) => prev.filter((item) => item.id !== id));
      onNotify('success', 'Removed item from schedule queue.');
    } catch {
      onNotify('error', 'Failed to remove item.');
    }
  };

  if (loading) {
    return (
      <div className="py-16 flex items-center justify-center gap-3 text-slate-400 text-xs">
        <Loader2 size={20} className="animate-spin text-[#c5a059]" />
        Loading Auto-Post Scheduler...
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: Recurring Schedule Config */}
      <form
        onSubmit={handleSaveConfig}
        className="lg:col-span-5 bg-[#0b1021] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 text-xs shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-purple-500/15 border border-purple-500/40 text-purple-300 text-[10px] font-bold uppercase tracking-widest">
              <CalendarClock size={11} /> Recurring Auto-Poster
            </span>
            <h3 className="text-lg font-serif font-bold text-white mt-1.5">
              Automatic Publishing Schedule
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Publishes fresh, non-duplicate articles automatically even when nobody is online.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCfg((p) => ({ ...p, enabled: !p.enabled }))}
            className={`px-3 py-1.5 rounded-full text-[11px] font-bold border flex items-center gap-1.5 shrink-0 transition ${
              cfg.enabled
                ? 'bg-emerald-950 border-emerald-500 text-emerald-300'
                : 'bg-slate-900 border-slate-700 text-slate-400'
            }`}
          >
            {cfg.enabled ? <Play size={11} /> : <PauseCircle size={12} />}
            {cfg.enabled ? 'Active' : 'Paused'}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setCfg((p) => ({ ...p, mode: 'interval' }))}
            className={`py-2 px-3 rounded-lg font-bold border transition ${
              cfg.mode === 'interval'
                ? 'bg-[#c5a059]/15 border-[#c5a059] text-[#f3d27a]'
                : 'bg-slate-950 border-slate-800 text-slate-400'
            }`}
          >
            Fixed Interval (5–10080 min)
          </button>
          <button
            type="button"
            onClick={() => setCfg((p) => ({ ...p, mode: 'daily' }))}
            className={`py-2 px-3 rounded-lg font-bold border transition ${
              cfg.mode === 'daily'
                ? 'bg-[#c5a059]/15 border-[#c5a059] text-[#f3d27a]'
                : 'bg-slate-950 border-slate-800 text-slate-400'
            }`}
          >
            Fixed Daily Times
          </button>
        </div>

        {cfg.mode === 'interval' ? (
          <div>
            <label className="block text-slate-300 font-semibold mb-1.5">
              Post Interval in Minutes (5 min to 7 days / 10080 min — evaluated every 1 min by cron)
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {[
                { label: '15m', mins: 15 },
                { label: '30m', mins: 30 },
                { label: '1h', mins: 60 },
                { label: '6h', mins: 360 },
                { label: '12h', mins: 720 },
                { label: '24h', mins: 1440 },
                { label: '72h', mins: 4320 },
              ].map((preset) => {
                const currentMins = cfg.intervalMinutes ?? cfg.intervalHours * 60;
                return (
                  <button
                    key={preset.mins}
                    type="button"
                    onClick={() =>
                      setCfg((p) => ({
                        ...p,
                        intervalMinutes: preset.mins,
                        intervalHours: Math.max(1, Math.round(preset.mins / 60)),
                      }))
                    }
                    className={`px-2.5 py-1 rounded-lg border font-semibold ${
                      currentMins === preset.mins
                        ? 'bg-[#c5a059] text-black border-[#c5a059]'
                        : 'bg-slate-950 text-slate-300 border-slate-800'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <input
              type="number"
              min={5}
              max={10080}
              value={cfg.intervalMinutes ?? cfg.intervalHours * 60}
              onChange={(e) => {
                const mins = Math.max(5, Math.min(10080, Number(e.target.value) || 60));
                setCfg((p) => ({
                  ...p,
                  intervalMinutes: mins,
                  intervalHours: Math.max(1, Math.round(mins / 60)),
                }));
              }}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white outline-none"
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-300 font-semibold mb-1">
                Daily Times (24h, comma separated)
              </label>
              <input
                type="text"
                value={cfg.dailyTimes}
                onChange={(e) => setCfg((p) => ({ ...p, dailyTimes: e.target.value }))}
                placeholder="09:00, 18:00"
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono outline-none"
              />
            </div>
            <div>
              <label className="block text-slate-300 font-semibold mb-1">
                Timezone
              </label>
              <select
                value={cfg.timezoneOffsetMin}
                onChange={(e) =>
                  setCfg((p) => ({ ...p, timezoneOffsetMin: Number(e.target.value) }))
                }
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-white outline-none"
              >
                <option value={330}>IST (UTC+5:30 India)</option>
                <option value={240}>GST/GET (UTC+4:00 Dubai/Tbilisi)</option>
                <option value={0}>UTC (GMT+0:00)</option>
                <option value={-300}>EST (UTC-5:00 New York)</option>
              </select>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-slate-400 font-semibold mb-1">
              Default Category
            </label>
            <select
              value={cfg.defaultCategory}
              onChange={(e) => setCfg((p) => ({ ...p, defaultCategory: e.target.value }))}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-white outline-none"
            >
              <option value="Auto">Auto-Detect</option>
              {EDITOR_BLOG_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <label className="flex items-center gap-2 cursor-pointer text-slate-200 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 w-full">
              <input
                type="checkbox"
                checked={cfg.autoPublish}
                onChange={(e) => setCfg((p) => ({ ...p, autoPublish: e.target.checked }))}
                className="h-3.5 w-3.5 accent-[#c5a059]"
              />
              <span>Publish Live Automatically</span>
            </label>
          </div>
        </div>

        <div>
          <label className="block text-slate-300 font-semibold mb-1">
            Rotating Topic Pool (One topic per line — auto-rotates without repeats)
          </label>
          <textarea
            rows={5}
            value={topicPoolText}
            onChange={(e) => setTopicPoolText(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-lg px-3 py-2 text-slate-200 outline-none leading-relaxed"
          />
        </div>

        {cfg.nextRunAt && cfg.enabled && (
          <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-700/40 text-emerald-200 text-[11px] flex items-center gap-2">
            <Clock size={14} className="text-emerald-400 shrink-0" />
            <span>
              Next automatic run:{' '}
              <strong>{new Date(cfg.nextRunAt).toLocaleString()}</strong>
            </span>
          </div>
        )}

        <div className="pt-2 flex flex-wrap items-center gap-2.5">
          <button
            type="submit"
            disabled={savingCfg}
            className="flex-1 py-2.5 px-4 bg-gradient-to-r from-[#c5a059] to-[#d4af37] text-black font-bold uppercase tracking-wider rounded-xl shadow flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            {savingCfg && <Loader2 size={14} className="animate-spin" />}
            Save Schedule
          </button>
          <button
            type="button"
            disabled={runningDue}
            onClick={handleRunDueNow}
            className="py-2.5 px-4 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-semibold rounded-xl flex items-center gap-1.5 disabled:opacity-50"
          >
            {runningDue ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
            Run Due Now
          </button>
        </div>
      </form>

      {/* Right: Queue Specific Topics for Future Dates */}
      <div className="lg:col-span-7 space-y-5">
        <form
          onSubmit={handleAddQueuedPost}
          className="bg-[#0b1021] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-3.5 text-xs shadow-xl"
        >
          <h3 className="text-lg font-serif font-bold text-white">
            Queue a Specific Topic for a Future Date
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <input
                required
                type="text"
                value={newTopic}
                onChange={(e) => setNewTopic(e.target.value)}
                placeholder="Topic to publish automatically on the scheduled date..."
                className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-xl px-3.5 py-2.5 text-white outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <input
                type="text"
                value={newInstructions}
                onChange={(e) => setNewInstructions(e.target.value)}
                placeholder="Optional angle or focus notes..."
                className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-xl px-3.5 py-2 text-slate-200 outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Scheduled Date &amp; Time *
              </label>
              <input
                required
                type="datetime-local"
                value={newScheduledFor}
                onChange={(e) => setNewScheduledFor(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Category</label>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white outline-none"
              >
                <option value="Auto">Auto-Detect</option>
                {EDITOR_BLOG_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-2 cursor-pointer text-slate-300">
              <input
                type="checkbox"
                checked={newAutoPublish}
                onChange={(e) => setNewAutoPublish(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#c5a059]"
              />
              Publish live automatically (uncheck to save as Draft)
            </label>
            <button
              type="submit"
              disabled={addingQueue || !newTopic.trim()}
              className="px-4 py-2 bg-[#c5a059] hover:bg-[#d4af37] text-black font-bold rounded-lg flex items-center gap-1.5 shadow disabled:opacity-40"
            >
              {addingQueue ? <Loader2 size={13} className="animate-spin" /> : <Plus size={14} />}
              Add to Queue
            </button>
          </div>
        </form>

        {/* Scheduled Queue List */}
        <div className="bg-[#0b1021] border border-slate-800 rounded-2xl p-5 space-y-3 shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-white">
              Scheduled Queue &amp; Run History ({queue.length})
            </h3>
            <button
              type="button"
              onClick={loadScheduler}
              className="text-xs text-slate-400 hover:text-white flex items-center gap-1"
            >
              <RefreshCw size={12} /> Refresh
            </button>
          </div>

          {queue.length === 0 ? (
            <div className="py-10 text-center text-slate-500 text-xs">
              No queued topics yet. Add topics above for future dates or enable the Recurring Auto-Poster on the left.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
              {queue.map((item) => (
                <div
                  key={item.id}
                  className="p-3.5 rounded-xl bg-slate-950/85 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider ${
                          item.status === 'PUBLISHED'
                            ? 'bg-emerald-950 text-emerald-300 border border-emerald-700/60'
                            : item.status === 'FAILED'
                              ? 'bg-red-950 text-red-300 border border-red-700/60'
                              : item.status === 'PROCESSING'
                                ? 'bg-blue-950 text-blue-300 border border-blue-700/60'
                                : 'bg-amber-950 text-amber-300 border border-amber-700/60'
                        }`}
                      >
                        {item.status}
                      </span>
                      <span className="text-[11px] text-slate-400 flex items-center gap-1">
                        <Clock size={11} className="text-[#c5a059]" />
                        {new Date(item.scheduledFor).toLocaleString()}
                      </span>
                      <span className="text-[10px] text-slate-500">{item.category}</span>
                    </div>
                    <p className="text-xs font-bold text-white">{item.topic}</p>
                    {item.errorMessage && (
                      <p className="text-[11px] text-red-400 flex items-center gap-1">
                        <AlertCircle size={11} /> {item.errorMessage}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {(item.status === 'PENDING' || item.status === 'FAILED') && (
                      <button
                        type="button"
                        disabled={runningPostId === item.id}
                        onClick={() => handleRunSpecific(item.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#c5a059]/20 hover:bg-[#c5a059] text-[#f3d27a] hover:text-black border border-[#c5a059]/40 text-[11px] font-bold flex items-center gap-1 transition disabled:opacity-50"
                      >
                        {runningPostId === item.id ? (
                          <Loader2 size={11} className="animate-spin" />
                        ) : (
                          <Play size={11} />
                        )}
                        Run Now
                      </button>
                    )}
                    {item.status === 'PUBLISHED' && (
                      <Link
                        href="/blogs"
                        target="_blank"
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-950 hover:bg-emerald-900 border border-emerald-700/60 text-emerald-300 text-[11px] font-semibold flex items-center gap-1"
                      >
                        View <ExternalLink size={10} />
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteQueued(item.id)}
                      className="p-1.5 rounded-lg bg-slate-900 hover:bg-red-950 text-slate-400 hover:text-red-400 transition"
                      title="Delete queued item"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 4. ALL-IN-ONE BLOG LIBRARY CONTROLS PANEL
 * ========================================================================== */
export function BlogLibraryPanel({
  refreshSignal,
  onOpenEditor,
  onNotify,
}: {
  refreshSignal: number;
  onOpenEditor: (draft: BlogEditorDraft, initialTab?: 'edit' | 'preview') => void;
  onNotify: (type: 'success' | 'error' | 'warning', text: string) => void;
}) {
  const [blogs, setBlogs] = useState<LibraryBlogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PUBLISHED' | 'DRAFT' | 'FEATURED'>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [syncingNews, setSyncingNews] = useState(false);

  const handleSyncNewsNow = async () => {
    setSyncingNews(true);
    try {
      const res = await fetch('/api/admin/ai/news-sync', { method: 'POST' });
      const json = await res.json();
      if (res.ok && json.success) {
        onNotify('success', json.message || 'Live news wire synced!');
      } else {
        onNotify('error', json.message || 'News sync failed.');
      }
    } catch {
      onNotify('error', 'Network error while syncing live news wire.');
    } finally {
      setSyncingNews(false);
    }
  };

  useEffect(() => {
    let ignore = false;
    async function init() {
      try {
        const res = await fetch('/api/admin/blogs');
        const json = await res.json();
        if (!ignore && json.success && Array.isArray(json.data)) {
          setBlogs(json.data);
        }
      } catch {
        if (!ignore) onNotify('error', 'Could not load blog library.');
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    init();
    return () => {
      ignore = true;
    };
  }, [onNotify, refreshSignal]);

  const handleToggle = async (blog: LibraryBlogItem, field: 'published' | 'featured') => {
    setBusyId(`${field}-${blog.id}`);
    try {
      const res = await fetch(`/api/admin/blogs/${blog.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [field]: !blog[field] }),
      });
      const json = await res.json();
      if (json.success) {
        setBlogs((prev) =>
          prev.map((b) => (b.id === blog.id ? { ...b, [field]: !b[field] } : b))
        );
        onNotify(
          'success',
          field === 'published'
            ? !blog.published
              ? `"${blog.title}" is now visible on /blogs.`
              : `"${blog.title}" moved to hidden Draft.`
            : !blog.featured
              ? `"${blog.title}" pinned as Featured!`
              : `"${blog.title}" unpinned from Featured.`
        );
      }
    } catch {
      onNotify('error', 'Failed to update blog status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (blog: LibraryBlogItem) => {
    if (!confirm(`Delete "${blog.title}" permanently?`)) return;
    setBusyId(`del-${blog.id}`);
    try {
      const res = await fetch(`/api/admin/blogs/${blog.id}`, { method: 'DELETE' });
      if (res.ok) {
        setBlogs((prev) => prev.filter((b) => b.id !== blog.id));
        onNotify('success', 'Article deleted from library.');
      }
    } catch {
      onNotify('error', 'Failed to delete article.');
    } finally {
      setBusyId(null);
    }
  };

  const openLibraryItemInModal = (blog: LibraryBlogItem, tab: 'edit' | 'preview') => {
    let takeawaysArr: string[] = [];
    if (blog.takeaways) {
      try {
        const parsed = JSON.parse(blog.takeaways);
        takeawaysArr = Array.isArray(parsed) ? parsed : [blog.takeaways];
      } catch {
        takeawaysArr = [blog.takeaways];
      }
    }
    let tagsArr: string[] = [];
    if (blog.tags) {
      try {
        const parsed = JSON.parse(blog.tags);
        tagsArr = Array.isArray(parsed) ? parsed : [blog.tags];
      } catch {
        tagsArr = blog.tags.split(',').map((t) => t.trim());
      }
    }

    onOpenEditor(
      {
        blogId: blog.id,
        title: blog.title,
        slug: blog.slug,
        excerpt: blog.excerpt,
        content: blog.content,
        takeawaysText: takeawaysArr.join('\n'),
        tagsText: tagsArr.join(', '),
        category: blog.category,
        readTime: blog.readTime,
        authorName: blog.authorName,
        authorRole: blog.authorRole,
        image: blog.image,
        imagePrompt: '',
        published: blog.published,
        featured: blog.featured,
      },
      tab
    );
  };

  const filtered = blogs.filter((b) => {
    if (statusFilter === 'PUBLISHED' && !b.published) return false;
    if (statusFilter === 'DRAFT' && b.published) return false;
    if (statusFilter === 'FEATURED' && !b.featured) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        b.title.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q) ||
        b.excerpt.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="bg-[#0b1021] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5 shadow-xl">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          {(['ALL', 'PUBLISHED', 'DRAFT', 'FEATURED'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                statusFilter === tab
                  ? 'bg-[#c5a059] text-black shadow'
                  : 'bg-slate-950 border border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              {tab === 'ALL'
                ? `All (${blogs.length})`
                : tab === 'PUBLISHED'
                  ? `Published (${blogs.filter((b) => b.published).length})`
                  : tab === 'DRAFT'
                    ? `Drafts (${blogs.filter((b) => !b.published).length})`
                    : `Featured (${blogs.filter((b) => b.featured).length})`}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
          <button
            type="button"
            disabled={syncingNews}
            onClick={handleSyncNewsNow}
            className="px-3 py-2 rounded-lg bg-slate-950 hover:bg-slate-800 border border-[#c5a059]/40 text-[#f3d27a] text-xs font-semibold flex items-center gap-1.5 transition shrink-0 disabled:opacity-50"
            title="Sync fresh Finnhub / Alpha Vantage / Business RSS headlines onto published articles"
          >
            {syncingNews ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Newspaper size={13} />
            )}
            {syncingNews ? 'Syncing Wire...' : 'Sync News Wire'}
          </button>

          <div className="relative flex-1 md:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search library by title or topic..."
              className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-lg pl-9 pr-3 py-2 text-xs text-white outline-none"
            />
          </div>
        </div>
      </div>

      {loading ? (
        <div className="py-16 flex items-center justify-center gap-2 text-slate-400 text-xs">
          <Loader2 size={18} className="animate-spin text-[#c5a059]" />
          Loading blog library...
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-14 text-center text-slate-500 text-xs">
          <BookOpen size={30} className="mx-auto mb-2 text-slate-600" />
          No articles match the selected filter.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((blog) => (
            <div
              key={blog.id}
              className="p-3.5 rounded-xl bg-slate-950/85 border border-slate-800 hover:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-20 h-14 rounded-lg overflow-hidden border border-slate-800 bg-slate-900 shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={blog.image || '/vision-wide-Dafp-BMf.jpg'}
                    alt={blog.title}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-[#c5a059]">
                      {blog.category}
                    </span>
                    <span className="text-[10px] text-slate-500">{blog.readTime}</span>
                  </div>
                  <h4 className="text-sm font-bold text-white truncate">{blog.title}</h4>
                  <p className="text-[11px] font-mono text-slate-500 truncate">/{blog.slug}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={busyId === `published-${blog.id}`}
                  onClick={() => handleToggle(blog, 'published')}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border flex items-center gap-1 transition ${
                    blog.published
                      ? 'bg-emerald-950/80 border-emerald-700/60 text-emerald-300 hover:bg-emerald-900'
                      : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                  }`}
                  title={blog.published ? 'Click to hide (Draft)' : 'Click to publish live'}
                >
                  {blog.published ? <Globe size={11} /> : <EyeOff size={11} />}
                  {blog.published ? 'Live' : 'Draft'}
                </button>

                <button
                  type="button"
                  disabled={busyId === `featured-${blog.id}`}
                  onClick={() => handleToggle(blog, 'featured')}
                  className={`p-1.5 rounded-lg border transition ${
                    blog.featured
                      ? 'bg-[#c5a059]/20 border-[#c5a059] text-[#f3d27a]'
                      : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-[#c5a059]'
                  }`}
                  title={blog.featured ? 'Unpin featured' : 'Pin as featured at top'}
                >
                  <Star size={13} className={blog.featured ? 'fill-[#c5a059]' : ''} />
                </button>

                <a
                  href={`/blogs/${blog.slug}${blog.published ? '' : '?preview=true'}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-semibold flex items-center gap-1"
                  title={blog.published ? 'Open live SEO article page' : 'Open admin draft preview URL (?preview=true)'}
                >
                  <ExternalLink size={11} className="text-[#c5a059]" />
                  {blog.published ? 'Page' : 'Draft URL'}
                </a>

                <button
                  type="button"
                  onClick={() => openLibraryItemInModal(blog, 'preview')}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold flex items-center gap-1"
                  title="Live Visitor Preview"
                >
                  <Eye size={12} className="text-emerald-400" /> Preview
                </button>

                <button
                  type="button"
                  onClick={() => openLibraryItemInModal(blog, 'edit')}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-semibold flex items-center gap-1"
                >
                  <Edit3 size={12} className="text-[#c5a059]" /> Edit
                </button>

                <button
                  type="button"
                  disabled={busyId === `del-${blog.id}`}
                  onClick={() => handleDelete(blog)}
                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-red-950 text-slate-400 hover:text-red-400 transition"
                  title="Delete article"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
