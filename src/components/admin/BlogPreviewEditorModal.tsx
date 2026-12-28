'use client';

import { useState } from 'react';
import {
  X,
  FileText,
  Eye,
  Edit3,
  Upload,
  Wand2,
  Loader2,
  Star,
  CheckCircle2,
  Clock,
  Tag,
  Globe,
  EyeOff,
  Sparkles,
  ExternalLink,
} from 'lucide-react';

export const EDITOR_BLOG_CATEGORIES = [
  'Networking & Trust',
  'Global Expansion',
  'Cross-Border Trade',
  'Leadership & Scaling',
  'Capital & Investment',
  'Leadership',
  'Innovation',
  'Strategic Partnerships',
];

export interface BlogEditorDraft {
  blogId?: string;
  messageId?: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  takeawaysText: string;
  tagsText: string;
  faqItems?: Array<{ question: string; answer: string }>;
  category: string;
  readTime: string;
  authorName: string;
  authorRole: string;
  image: string;
  imagePrompt: string;
  published: boolean;
  featured: boolean;
}

interface Props {
  draft: BlogEditorDraft;
  initialTab?: 'edit' | 'preview';
  onClose: () => void;
  onSaved: (savedBlog: {
    id: string;
    title: string;
    slug: string;
    image: string;
    published: boolean;
    featured: boolean;
  }) => void;
  onNotify: (type: 'success' | 'error' | 'warning', text: string) => void;
}

export default function BlogPreviewEditorModal({
  draft: initialDraft,
  initialTab = 'edit',
  onClose,
  onSaved,
  onNotify,
}: Props) {
  const [draft, setDraft] = useState<BlogEditorDraft>(initialDraft);
  const [activeTab, setActiveTab] = useState<'edit' | 'preview'>(initialTab);
  const [saving, setSaving] = useState(false);
  const [generatingImg, setGeneratingImg] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);

  const takeawaysList = draft.takeawaysText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const tagsList = draft.tagsText
    .split(',')
    .map((t) => t.replace(/^#/, '').trim())
    .filter(Boolean);

  const paragraphs = draft.content
    .split('\n\n')
    .map((p) => p.trim())
    .filter(Boolean);

  const handleUploadImage = async (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('error', 'Please select a valid image file (JPG, PNG, WEBP, GIF, or SVG).');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      onNotify('error', 'Image exceeds the 12 MB limit.');
      return;
    }

    setUploadingImg(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (draft.messageId) formData.append('messageId', draft.messageId);

      const res = await fetch('/api/admin/ai/upload-image', {
        method: 'POST',
        body: formData,
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.imageUrl) {
        onNotify('error', json.message || 'Image upload failed.');
        return;
      }
      setDraft((prev) => ({ ...prev, image: json.imageUrl }));
      onNotify('success', 'Cover image uploaded and permanently saved!');
    } catch {
      onNotify('error', 'Network error while uploading image.');
    } finally {
      setUploadingImg(false);
    }
  };

  const handleGenerateCover = async () => {
    if (generatingImg) return;
    setGeneratingImg(true);
    try {
      const res = await fetch('/api/admin/ai/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt:
            draft.imagePrompt ||
            `Cinematic 16:9 editorial photograph representing "${draft.title}" (${draft.category}), full-bleed, no text, no watermarks`,
          title: draft.title,
          category: draft.category,
          aspectRatio: '16:9',
          messageId: draft.messageId,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.imageUrl) {
        onNotify('error', json.message || 'Failed to generate cover artwork.');
        return;
      }
      setDraft((prev) => ({ ...prev, image: json.imageUrl }));
      onNotify('success', `New cover artwork generated (${json.modelUsed})!`);
    } catch {
      onNotify('error', 'Network error while generating cover artwork.');
    } finally {
      setGeneratingImg(false);
    }
  };

  const handleSave = async (e?: React.FormEvent, overridePublish?: boolean) => {
    if (e) e.preventDefault();
    if (saving) return;

    if (!draft.title.trim() || !draft.excerpt.trim() || !draft.content.trim()) {
      onNotify('error', 'Title, summary excerpt, and article content are required.');
      setActiveTab('edit');
      return;
    }

    const finalPublished =
      overridePublish !== undefined ? overridePublish : draft.published;

    setSaving(true);
    try {
      const res = await fetch('/api/admin/ai/publish-blog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          blogId: draft.blogId,
          messageId: draft.messageId,
          title: draft.title,
          slug: draft.slug,
          excerpt: draft.excerpt,
          content: draft.content,
          takeaways: takeawaysList,
          tags: tagsList,
          faqItems: draft.faqItems,
          image: draft.image,
          imagePrompt: draft.imagePrompt,
          category: draft.category,
          readTime: draft.readTime,
          authorName: draft.authorName,
          authorRole: draft.authorRole,
          published: finalPublished,
          featured: draft.featured,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.data) {
        onNotify('error', json.message || 'Failed to save blog article.');
        return;
      }

      onSaved({
        id: json.data.id,
        title: json.data.title,
        slug: json.data.slug,
        image: json.data.image,
        published: json.data.published,
        featured: json.data.featured,
      });
    } catch {
      onNotify('error', 'Network error while saving article.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-[#0b1021] border border-[#c5a059]/45 rounded-2xl w-full max-w-4xl shadow-2xl my-4 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header with Instant Edit / Live Visitor Preview Switcher */}
        <div className="px-5 py-3.5 bg-slate-950 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#c5a059]/15 border border-[#c5a059]/40 flex items-center justify-center text-[#c5a059]">
              <FileText size={16} />
            </div>
            <div>
              <h3 className="font-bold text-sm text-white">
                {draft.blogId ? 'Edit & Preview Article' : 'Review, Preview & Publish Article'}
              </h3>
              <p className="text-[11px] text-slate-400">
                Switch tabs anytime to inspect the exact visitor view before saving.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex p-1 rounded-xl bg-slate-900 border border-slate-800">
              <button
                type="button"
                onClick={() => setActiveTab('edit')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                  activeTab === 'edit'
                    ? 'bg-[#c5a059] text-black shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Edit3 size={13} /> Edit Article
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('preview')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                  activeTab === 'preview'
                    ? 'bg-emerald-500 text-black shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Eye size={13} /> Live Visitor Preview
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
              title="Close editor"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Quick Publish / Featured Status Strip */}
        <div className="px-5 py-2.5 bg-slate-900/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => setDraft((p) => ({ ...p, published: !p.published }))}
              className={`px-3 py-1 rounded-full text-[11px] font-bold border flex items-center gap-1.5 transition ${
                draft.published
                  ? 'bg-emerald-950/80 border-emerald-500/60 text-emerald-300'
                  : 'bg-slate-800 border-slate-700 text-slate-300'
              }`}
            >
              {draft.published ? <Globe size={12} /> : <EyeOff size={12} />}
              Status: {draft.published ? 'Published Live' : 'Draft (Hidden)'}
            </button>

            <button
              type="button"
              onClick={() => setDraft((p) => ({ ...p, featured: !p.featured }))}
              className={`px-3 py-1 rounded-full text-[11px] font-bold border flex items-center gap-1.5 transition ${
                draft.featured
                  ? 'bg-[#c5a059]/20 border-[#c5a059] text-[#f3d27a]'
                  : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
              }`}
            >
              <Star size={12} className={draft.featured ? 'fill-[#c5a059]' : ''} />
              {draft.featured ? 'Featured at Top of /blogs' : 'Pin as Featured'}
            </button>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[11px] font-mono text-slate-400 truncate max-w-xs">
              /blogs/{draft.slug || 'auto-generated-url'}
            </span>
            {draft.blogId && draft.slug && (
              <a
                href={`/blogs/${draft.slug}${draft.published ? '' : '?preview=true'}`}
                target="_blank"
                rel="noreferrer"
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-[#f3d27a] flex items-center gap-1 shrink-0"
              >
                {draft.published ? 'Open Live URL' : 'Open Draft ?preview=true'}
                <ExternalLink size={10} />
              </a>
            )}
          </div>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          {activeTab === 'edit' ? (
            <form id="blog-preview-editor-form" onSubmit={handleSave} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-slate-300 font-semibold mb-1">
                    Article Headline *
                  </label>
                  <input
                    required
                    type="text"
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-lg px-3.5 py-2.5 text-sm text-white outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 font-semibold mb-1">
                    Clean SEO URL Slug
                  </label>
                  <input
                    type="text"
                    value={draft.slug}
                    onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
                    placeholder="auto-created-from-headline"
                    className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-lg px-3 py-2 text-slate-200 font-mono outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">
                      Category
                    </label>
                    <select
                      value={draft.category}
                      onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-lg px-2.5 py-2 text-white outline-none"
                    >
                      {EDITOR_BLOG_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">
                      Read Time
                    </label>
                    <input
                      type="text"
                      value={draft.readTime}
                      onChange={(e) => setDraft({ ...draft, readTime: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-lg px-3 py-2 text-white outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-slate-400 font-semibold mb-1">
                    SEO Tags (Comma separated)
                  </label>
                  <input
                    type="text"
                    value={draft.tagsText}
                    onChange={(e) => setDraft({ ...draft, tagsText: e.target.value })}
                    placeholder="Cross-Border Trade, UAE-India, Executive Strategy"
                    className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-lg px-3 py-2 text-white outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">
                      Author Name
                    </label>
                    <input
                      type="text"
                      value={draft.authorName}
                      onChange={(e) => setDraft({ ...draft, authorName: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-lg px-3 py-2 text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">
                      Author Role
                    </label>
                    <input
                      type="text"
                      value={draft.authorRole}
                      onChange={(e) => setDraft({ ...draft, authorRole: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-lg px-3 py-2 text-white outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Cover Artwork Box */}
              <div className="p-4 rounded-xl bg-slate-950/90 border border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-200 font-semibold">
                    Widescreen Cover Artwork (Saved Permanently in Database)
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      className={`px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-[#c5a059]/40 text-white font-bold text-[11px] flex items-center gap-1.5 transition cursor-pointer ${
                        uploadingImg ? 'opacity-50 pointer-events-none' : ''
                      }`}
                    >
                      {uploadingImg ? (
                        <Loader2 size={12} className="animate-spin text-[#c5a059]" />
                      ) : (
                        <Upload size={12} className="text-[#c5a059]" />
                      )}
                      {uploadingImg ? 'Uploading...' : 'Upload Image'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0] || null;
                          e.target.value = '';
                          handleUploadImage(file);
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={handleGenerateCover}
                      disabled={generatingImg}
                      className="px-3 py-1.5 rounded-lg bg-[#c5a059] hover:bg-[#d4af37] text-black font-bold text-[11px] flex items-center gap-1.5 transition disabled:opacity-50"
                    >
                      {generatingImg ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Wand2 size={12} />
                      )}
                      {generatingImg ? 'Generating...' : 'Generate New Cover'}
                    </button>
                  </div>
                </div>

                {draft.image && (
                  <div className="relative h-44 w-full rounded-xl overflow-hidden border border-slate-800 bg-slate-900">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={draft.image}
                      alt="Cover preview"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      Cover Image URL (leave blank to auto-generate on save)
                    </label>
                    <input
                      type="text"
                      value={draft.image}
                      onChange={(e) => setDraft({ ...draft, image: e.target.value })}
                      placeholder="/api/uploads/..."
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-white font-mono text-[11px] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      Visual Direction Prompt
                    </label>
                    <input
                      type="text"
                      value={draft.imagePrompt}
                      onChange={(e) => setDraft({ ...draft, imagePrompt: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-200 text-[11px] outline-none"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Summary Excerpt *
                </label>
                <textarea
                  required
                  rows={2}
                  value={draft.excerpt}
                  onChange={(e) => setDraft({ ...draft, excerpt: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-lg px-3 py-2 text-white outline-none resize-none"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Executive Bullet Takeaways (One per line)
                </label>
                <textarea
                  rows={3}
                  value={draft.takeawaysText}
                  onChange={(e) => setDraft({ ...draft, takeawaysText: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-lg px-3 py-2 text-white outline-none resize-none"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Full Article Body (Clean human prose, paragraphs separated by blank lines) *
                </label>
                <textarea
                  required
                  rows={10}
                  value={draft.content}
                  onChange={(e) => setDraft({ ...draft, content: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-lg px-3.5 py-2.5 text-white outline-none leading-relaxed"
                />
              </div>
            </form>
          ) : (
            /* Exact Live Visitor Preview Layout (matching /blogs) */
            <div className="max-w-3xl mx-auto bg-[#070b19] border border-[#c5a059]/30 rounded-2xl p-6 sm:p-9 shadow-xl space-y-6">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-emerald-400">
                  <Sparkles size={12} /> Visitor Preview — Exact /blogs Layout
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab('edit')}
                  className="text-xs text-[#c5a059] hover:text-[#f3d27a] font-semibold"
                >
                  ← Back to Edit Text
                </button>
              </div>

              <div>
                <div className="flex flex-wrap items-center gap-2.5 text-xs mb-3">
                  <span className="px-2.5 py-1 rounded bg-[#c5a059] text-black text-[10px] font-bold uppercase tracking-wider">
                    {draft.category}
                  </span>
                  {draft.featured && (
                    <span className="px-2 py-1 rounded bg-amber-950 border border-[#c5a059]/40 text-[#f3d27a] text-[10px] font-bold uppercase tracking-wider flex items-center gap-1">
                      <Star size={10} className="fill-[#c5a059]" /> Featured Pick
                    </span>
                  )}
                  <span className="text-slate-400 inline-flex items-center gap-1">
                    <Clock size={12} className="text-[#c5a059]" />
                    {draft.readTime || '5 min read'}
                  </span>
                </div>

                <h2 className="text-2xl sm:text-4xl font-serif font-bold text-white leading-tight">
                  {draft.title || 'Untitled Executive Article'}
                </h2>

                <p className="text-slate-300 text-sm mt-3 leading-relaxed">
                  {draft.excerpt}
                </p>

                <div className="mt-4 pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-white">
                      {draft.authorName || 'GBN Executive Board'}
                    </div>
                    <div className="text-xs text-[#c5a059]">
                      {draft.authorRole || 'Global Business Network Leadership'}
                    </div>
                  </div>
                  {tagsList.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {tagsList.map((tag, i) => (
                        <span
                          key={i}
                          className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-slate-300 text-[10px] font-medium flex items-center gap-1"
                        >
                          <Tag size={9} className="text-[#c5a059]" /> {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {draft.image && (
                <div className="relative h-64 sm:h-80 w-full rounded-xl overflow-hidden border border-slate-800 bg-slate-950">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={draft.image}
                    alt={draft.title}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              {takeawaysList.length > 0 && (
                <div className="p-5 bg-slate-950/80 border border-[#c5a059]/30 rounded-xl space-y-2.5">
                  <h4 className="text-xs uppercase font-bold tracking-widest text-[#c5a059] flex items-center gap-2">
                    <CheckCircle2 size={14} /> Executive Takeaways
                  </h4>
                  <ul className="space-y-2">
                    {takeawaysList.map((point, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-200 leading-relaxed"
                      >
                        <span className="text-[#c5a059] font-bold">&bull;</span>
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="space-y-4 text-sm sm:text-base text-slate-200 leading-relaxed">
                {paragraphs.map((p, idx) => {
                  const isShortHeading =
                    p.length < 95 && !p.endsWith('.') && !p.endsWith('!') && !p.startsWith('•');
                  return isShortHeading ? (
                    <h3
                      key={idx}
                      className="text-lg sm:text-xl font-serif font-bold text-[#f3d27a] pt-2"
                    >
                      {p}
                    </h3>
                  ) : (
                    <p key={idx} className="whitespace-pre-line font-light">
                      {p}
                    </p>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer Action Bar */}
        <div className="px-5 py-3.5 bg-slate-950 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition"
          >
            Cancel
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave(undefined, false)}
              className="px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold transition disabled:opacity-50"
            >
              Save as Draft
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave(undefined, true)}
              className="px-6 py-2.5 rounded-lg bg-gradient-to-r from-[#c5a059] to-[#d4af37] hover:from-[#d4af37] hover:to-[#e5c158] text-black text-xs font-bold uppercase tracking-wider shadow-lg flex items-center gap-2 transition disabled:opacity-50"
            >
              {saving && <Loader2 size={14} className="animate-spin" />}
              {draft.blogId ? 'Save & Publish Live' : 'Publish Live to /blogs'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
