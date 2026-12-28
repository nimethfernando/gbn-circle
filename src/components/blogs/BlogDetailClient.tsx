'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Share2,
  Check,
  Tag,
  User,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  Newspaper,
  ExternalLink,
  AlertTriangle,
} from 'lucide-react';

export interface BlogDetailData {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  category: string;
  readTime: string;
  dateFormatted: string;
  authorName: string;
  authorRole: string;
  image: string;
  featured: boolean;
  published: boolean;
  takeaways: string[];
  tags: string[];
  faqItems: Array<{ question: string; answer: string }>;
  paragraphs: string[];
  newsUpdates: Array<{
    id: string;
    headline: string;
    source: string;
    url: string;
    publishedAt: string;
  }>;
}

export interface RelatedBlogCard {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  category: string;
  readTime: string;
  image: string;
  authorName: string;
  dateFormatted: string;
}

export default function BlogDetailClient({
  article,
  related,
  isDraftPreview,
}: {
  article: BlogDetailData;
  related: RelatedBlogCard[];
  isDraftPreview: boolean;
}) {
  const [imgSrc, setImgSrc] = useState(
    article.image || `/api/media/banner/${article.slug}`
  );
  const [copied, setCopied] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const handleShare = () => {
    if (typeof window === 'undefined') return;
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#070b19] text-slate-900 dark:text-white pt-24 pb-24 transition-colors duration-200">
      {/* Draft Preview Ribbon (only visible to authenticated admins using ?preview=true) */}
      {isDraftPreview && (
        <div className="max-w-4xl mx-auto px-4 sm:px-6 mb-6">
          <div className="p-3.5 rounded-xl bg-amber-950/90 border border-amber-500/70 text-amber-100 text-xs flex flex-wrap items-center justify-between gap-3 shadow-lg">
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} className="text-amber-400 shrink-0" />
              <span>
                <strong>Admin Draft Preview Mode:</strong> This article is currently unpublished and only visible to signed-in administrators via <code className="text-amber-300">?preview=true</code>.
              </span>
            </div>
            <Link
              href="/admin/ai/studio"
              className="px-3 py-1 rounded-lg bg-[#c5a059] text-black font-bold text-[11px] uppercase tracking-wider shrink-0"
            >
              Back to AI Studio
            </Link>
          </div>
        </div>
      )}

      <article className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Back Link */}
        <div className="mb-6">
          <Link
            href="/blogs"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-[#b38838] dark:hover:text-[#c5a059] transition-colors"
          >
            <ArrowLeft size={14} /> Back to All GBN Perspectives
          </Link>
        </div>

        {/* Header Meta */}
        <header className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span className="px-2.5 py-1 rounded bg-[#c5a059] text-black text-[10px] font-bold uppercase tracking-wider shadow-xs">
              {article.category}
            </span>
            <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
              <Calendar size={12} className="text-[#b38838] dark:text-[#c5a059]" />
              {article.dateFormatted}
            </span>
            <span className="text-slate-400">&bull;</span>
            <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 font-medium">
              <Clock size={12} className="text-[#b38838] dark:text-[#c5a059]" />
              {article.readTime}
            </span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-serif font-bold text-slate-900 dark:text-white leading-tight tracking-tight">
            {article.title}
          </h1>

          <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed font-normal dark:font-light">
            {article.excerpt}
          </p>

          {/* Author & Share Row */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-[#c5a059]/30 flex items-center justify-center text-slate-700 dark:text-[#c5a059] shrink-0">
                <User size={16} />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  {article.authorName}
                </div>
                <div className="text-xs text-[#b38838] dark:text-[#c5a059] font-medium">
                  {article.authorRole}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleShare}
              className="px-3.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#c5a059]/50 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition cursor-pointer shadow-xs"
            >
              {copied ? (
                <>
                  <Check size={13} className="text-emerald-500" /> Link Copied!
                </>
              ) : (
                <>
                  <Share2 size={13} /> Share Article
                </>
              )}
            </button>
          </div>

          {/* SEO Tags */}
          {article.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {article.tags.map((tag, idx) => (
                <span
                  key={idx}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-medium"
                >
                  <Tag size={10} className="text-[#b38838] dark:text-[#c5a059]" />
                  {tag}
                </span>
              ))}
            </div>
          )}
        </header>

        {/* Widescreen Cover Artwork (with /api/media/banner/[slug] SVG guarantee) */}
        <div className="relative w-full aspect-[16/9] rounded-2xl overflow-hidden my-8 border border-slate-200 dark:border-slate-800 bg-slate-950 shadow-xl">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imgSrc}
            alt={article.title}
            onError={() => {
              const fallback = `/api/media/banner/${article.slug}`;
              if (imgSrc !== fallback) setImgSrc(fallback);
            }}
            className="w-full h-full object-cover"
          />
        </div>

        {/* Executive Takeaways */}
        {article.takeaways.length > 0 && (
          <section className="my-8 p-6 sm:p-7 bg-white dark:bg-slate-950/80 border border-slate-200 dark:border-[#c5a059]/35 rounded-2xl space-y-3 shadow-sm">
            <h2 className="text-xs uppercase font-bold tracking-widest text-[#b38838] dark:text-[#c5a059] flex items-center gap-2">
              <CheckCircle2 size={15} /> Executive Takeaways
            </h2>
            <ul className="space-y-2.5">
              {article.takeaways.map((point, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-200 leading-relaxed font-medium"
                >
                  <span className="text-[#b38838] dark:text-[#c5a059] font-bold">&bull;</span>
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Main Article Prose */}
        <section className="space-y-5 text-base sm:text-[17px] text-slate-700 dark:text-slate-200 leading-relaxed font-normal dark:font-light">
          {article.paragraphs.map((p, idx) => {
            const isShortHeading =
              p.length < 95 &&
              !p.endsWith('.') &&
              !p.endsWith('!') &&
              !p.startsWith('•');
            return isShortHeading ? (
              <h2
                key={idx}
                className="text-xl sm:text-2xl font-serif font-bold text-slate-900 dark:text-[#f3d27a] pt-4"
              >
                {p}
              </h2>
            ) : (
              <p key={idx} className="whitespace-pre-line">
                {p}
              </p>
            );
          })}
        </section>

        {/* Structured FAQ Section (Backed by Schema.org FAQPage JSON-LD) */}
        {article.faqItems.length > 0 && (
          <section className="mt-12 p-6 sm:p-7 rounded-2xl bg-white dark:bg-[#0b1021] border border-slate-200 dark:border-[#c5a059]/30 space-y-4 shadow-sm">
            <h2 className="text-lg sm:text-xl font-serif font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <HelpCircle size={18} className="text-[#b38838] dark:text-[#c5a059]" />
              Frequently Asked Executive Questions
            </h2>
            <div className="space-y-2.5">
              {article.faqItems.map((faq, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                      className="w-full px-4 py-3.5 text-left flex items-center justify-between gap-3 font-semibold text-sm text-slate-900 dark:text-white cursor-pointer"
                    >
                      <span>{faq.question}</span>
                      {isOpen ? (
                        <ChevronUp size={16} className="text-[#c5a059] shrink-0" />
                      ) : (
                        <ChevronDown size={16} className="text-slate-400 shrink-0" />
                      )}
                    </button>
                    {isOpen && (
                      <div className="px-4 pb-4 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed border-t border-slate-200/70 dark:border-slate-800/70 pt-3">
                        {faq.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Synced External Business & Market News Wire Updates */}
        {article.newsUpdates.length > 0 && (
          <section className="mt-12 p-6 rounded-2xl bg-white dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="text-sm uppercase font-bold tracking-widest text-[#b38838] dark:text-[#c5a059] flex items-center gap-2">
                <Newspaper size={15} /> Live Industry &amp; Market Wire Updates
              </h2>
              <span className="text-[10px] text-slate-500">Auto-synced hourly</span>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
              {article.newsUpdates.map((item) => (
                <a
                  key={item.id}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-3 flex items-start justify-between gap-3 group"
                >
                  <div>
                    <p className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 group-hover:text-[#b38838] dark:group-hover:text-[#c5a059] transition-colors">
                      {item.headline}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {item.source} &bull;{' '}
                      {new Date(item.publishedAt).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </p>
                  </div>
                  <ExternalLink
                    size={13}
                    className="text-slate-400 group-hover:text-[#c5a059] shrink-0 mt-1"
                  />
                </a>
              ))}
            </div>
          </section>
        )}

        {/* CTA Banner */}
        <div className="mt-12 pt-8 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Published by GBN Circle Thought Leadership Desk
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/events"
              className="px-5 py-2.5 bg-gradient-to-r from-[#c5a059] to-[#d4af37] text-black font-bold text-xs uppercase tracking-wider rounded-lg shadow-sm"
            >
              Explore Upcoming Sessions
            </Link>
            <Link
              href="/blogs"
              className="px-4 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-lg"
            >
              All Perspectives
            </Link>
          </div>
        </div>
      </article>

      {/* Related Perspectives */}
      {related.length > 0 && (
        <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 mt-20">
          <h2 className="text-2xl font-serif font-bold text-slate-900 dark:text-white mb-6">
            Related Perspectives
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {related.map((rel) => (
              <Link
                key={rel.id}
                href={`/blogs/${rel.slug}`}
                className="bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 hover:border-[#c5a059]/60 rounded-2xl overflow-hidden flex flex-col justify-between group transition-all shadow-sm hover:shadow-md"
              >
                <div>
                  <div className="relative h-44 w-full bg-slate-950 overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={rel.image || `/api/media/banner/${rel.slug}`}
                      alt={rel.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <span className="absolute top-3 left-3 text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-black/75 text-[#c5a059]">
                      {rel.category}
                    </span>
                  </div>
                  <div className="p-5">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mb-2">
                      {rel.dateFormatted} &bull; {rel.readTime}
                    </div>
                    <h3 className="text-base font-serif font-bold text-slate-900 dark:text-white group-hover:text-[#b38838] dark:group-hover:text-[#c5a059] line-clamp-2 leading-snug">
                      {rel.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-2 line-clamp-2 leading-relaxed">
                      {rel.excerpt}
                    </p>
                  </div>
                </div>
                <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs font-bold text-[#b38838] dark:text-[#c5a059]">
                  <span>{rel.authorName}</span>
                  <span className="inline-flex items-center gap-1">
                    Read <ArrowRight size={12} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
