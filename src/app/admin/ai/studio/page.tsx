'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Sparkles,
  KeyRound,
  Plus,
  Search,
  Trash2,
  Edit2,
  Send,
  Loader2,
  FileText,
  Image as ImageIcon,
  MessageSquare,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Download,
  Copy,
  Check,
  Settings,
  X,
  ChevronDown,
  ChevronUp,
  Menu,
  Clock,
  Wand2,
  BookmarkCheck,
  RefreshCw,
  Maximize2,
  SendHorizontal,
  Star,
  Upload,
} from 'lucide-react';
import ChangePasswordModal from '@/components/admin/ChangePasswordModal';

type AiMode = 'blog' | 'image' | 'chat';
type AspectRatio = '16:9' | '1:1' | '4:3' | '9:16';

interface StoredConfig {
  provider: string;
  keyHint: string;
  textModel: string;
  imageModel: string;
  customBaseUrl?: string | null;
}

interface SessionSummary {
  id: string;
  title: string;
  provider: string;
  messageCount: number;
  lastMessagePreview: string;
  lastMode: string;
  hasBlog: boolean;
  hasImage: boolean;
  createdAt: string;
  updatedAt: string;
}

interface GeneratedBlogDraft {
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  takeaways: string[];
  category: string;
  readTime: string;
  authorName: string;
  authorRole: string;
  imagePrompt?: string;
  image?: string;
}

interface ChatMessageItem {
  id: string;
  sessionId: string;
  role: 'user' | 'assistant' | string;
  mode: string;
  content: string;
  generatedBlog: GeneratedBlogDraft | null;
  generatedImage: string | null;
  publishedBlogId: string | null;
  createdAt: string;
}

interface EditBlogModalState {
  messageId: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  takeawaysText: string;
  category: string;
  readTime: string;
  authorName: string;
  authorRole: string;
  image: string;
  imagePrompt: string;
  published: boolean;
  featured: boolean;
}

const BLOG_CATEGORIES = [
  'Auto',
  'Networking & Trust',
  'Global Expansion',
  'Cross-Border Trade',
  'Leadership & Scaling',
  'Capital & Investment',
  'Leadership',
  'Innovation',
  'Strategic Partnerships',
];

const QUICK_STARTERS: Array<{
  mode: AiMode;
  title: string;
  subtitle: string;
  prompt: string;
}> = [
  {
    mode: 'blog',
    title: 'Cross-Border Trade Blog',
    subtitle: 'Full article + executive takeaways',
    prompt:
      'Write an authoritative executive blog article on how Indian and GCC founders are building resilient bilateral trade partnerships through vetted peer circles in 2026.',
  },
  {
    mode: 'blog',
    title: 'High-Trust Networking Essay',
    subtitle: 'GBN Circle thought leadership',
    prompt:
      'Write a compelling GBN Circle perspective on why curated invitation-only founder networks outperform mass digital networking for high-stakes joint ventures.',
  },
  {
    mode: 'image',
    title: 'Generate Blog Cover Image',
    subtitle: '16:9 luxury executive visual',
    prompt:
      'Ultra-clean luxury architectural executive boardroom overlooking a modern global skyline at golden twilight, warm champagne gold lighting and deep obsidian glass tones, editorial photography',
  },
  {
    mode: 'chat',
    title: 'Brainstorm 5 Blog Ideas',
    subtitle: 'Editorial calendar planning',
    prompt:
      'Suggest 5 high-impact blog article topics for GBN Circle members (founders & CXOs across India, UAE, and Georgia) with compelling headlines and target categories.',
  },
];

function formatRelativeTime(dateStr: string): string {
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return '';
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export default function AdminAiStudioPage() {
  const router = useRouter();
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);

  const [initializing, setInitializing] = useState(true);
  const [config, setConfig] = useState<StoredConfig | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);

  // Chat history state
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [historySearch, setHistorySearch] = useState('');
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [activeSessionTitle, setActiveSessionTitle] = useState('New AI Studio Session');
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [loadingSession, setLoadingSession] = useState(false);

  // Rename session inline state
  const [renamingSessionId, setRenamingSessionId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');

  // Composer state
  const [mode, setMode] = useState<AiMode>('blog');
  const [prompt, setPrompt] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Auto');
  const [autoGenerateImage, setAutoGenerateImage] = useState(true);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [attachedCoverImage, setAttachedCoverImage] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  // Per-message actions state
  const [expandedDraftIds, setExpandedDraftIds] = useState<Record<string, boolean>>({});
  const [generatingImgForMsg, setGeneratingImgForMsg] = useState<string | null>(null);
  const [uploadingImgForMsg, setUploadingImgForMsg] = useState<string | null>(null);
  const [uploadingComposerCover, setUploadingComposerCover] = useState(false);
  const [publishingMsgId, setPublishingMsgId] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  // Edit before publish modal
  const [editModal, setEditModal] = useState<EditBlogModalState | null>(null);
  const [modalSaving, setModalSaving] = useState(false);
  const [modalGeneratingImg, setModalGeneratingImg] = useState(false);
  const [modalUploadingImg, setModalUploadingImg] = useState(false);

  // Toast / banner feedback
  const [toast, setToast] = useState<{
    type: 'success' | 'error' | 'warning';
    text: string;
  } | null>(null);

  const showToast = useCallback(
    (type: 'success' | 'error' | 'warning', text: string) => {
      setToast({ type, text });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6500);
    return () => clearTimeout(t);
  }, [toast]);

  const scrollToBottom = useCallback(() => {
    setTimeout(() => {
      const container = messagesContainerRef.current;
      if (container) {
        container.scrollTo({
          top: container.scrollHeight,
          behavior: 'smooth',
        });
      }
    }, 80);
  }, []);

  const fetchSessions = useCallback(async (): Promise<SessionSummary[]> => {
    try {
      const res = await fetch('/api/admin/ai/sessions');
      if (res.status === 401) {
        router.push('/admin/login');
        return [];
      }
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setSessions(json.data);
        return json.data;
      }
    } catch (err) {
      console.error('Failed to fetch sessions:', err);
    }
    return [];
  }, [router]);

  const loadSessionMessages = useCallback(
    async (sessionId: string) => {
      setLoadingSession(true);
      setActiveSessionId(sessionId);
      setMobileHistoryOpen(false);
      try {
        const res = await fetch(`/api/admin/ai/sessions/${sessionId}`);
        if (res.status === 401) {
          router.push('/admin/login');
          return;
        }
        const json = await res.json();
        if (json.success && json.data) {
          setActiveSessionTitle(json.data.title || 'AI Session');
          setMessages(json.data.messages || []);
          scrollToBottom();
        }
      } catch (err) {
        console.error('Failed to load session:', err);
        showToast('error', 'Failed to load chat session history.');
      } finally {
        setLoadingSession(false);
      }
    },
    [router, scrollToBottom, showToast]
  );

  // Initial load: verify API key configured (redirect to /admin/ai if not) & load chat history
  useEffect(() => {
    let ignore = false;

    async function init() {
      try {
        const cfgRes = await fetch('/api/admin/ai/config');
        if (cfgRes.status === 401) {
          router.push('/admin/login');
          return;
        }
        const cfgJson = await cfgRes.json();
        if (ignore) return;

        if (!cfgJson.success || !cfgJson.configured || !cfgJson.data) {
          router.replace('/admin/ai');
          return;
        }

        setConfig(cfgJson.data);
        const list = await fetchSessions();
        if (!ignore && list.length > 0) {
          await loadSessionMessages(list[0].id);
        }
      } catch (err) {
        console.error('AI Studio init error:', err);
      } finally {
        if (!ignore) {
          setInitializing(false);
        }
      }
    }

    init();
    return () => {
      ignore = true;
    };
  }, [router, fetchSessions, loadSessionMessages]);

  const handleStartNewChat = () => {
    setActiveSessionId(null);
    setActiveSessionTitle('New AI Studio Session');
    setMessages([]);
    setAttachedCoverImage(null);
    setMobileHistoryOpen(false);
  };

  const handleDeleteSession = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (!confirm('Delete this chat session and its history permanently?')) return;

    try {
      const res = await fetch(`/api/admin/ai/sessions/${id}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (json.success) {
        const remaining = sessions.filter((s) => s.id !== id);
        setSessions(remaining);
        if (activeSessionId === id) {
          if (remaining.length > 0) {
            await loadSessionMessages(remaining[0].id);
          } else {
            handleStartNewChat();
          }
        }
        showToast('success', 'Chat session removed from history.');
      }
    } catch {
      showToast('error', 'Failed to delete session.');
    }
  };

  const handleSaveRename = async (id: string) => {
    const clean = renameText.trim();
    if (!clean) {
      setRenamingSessionId(null);
      return;
    }

    try {
      const res = await fetch(`/api/admin/ai/sessions/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: clean }),
      });
      const json = await res.json();
      if (json.success) {
        setSessions((prev) =>
          prev.map((s) => (s.id === id ? { ...s, title: clean } : s))
        );
        if (activeSessionId === id) {
          setActiveSessionTitle(clean);
        }
      }
    } catch {
      showToast('error', 'Failed to rename session.');
    } finally {
      setRenamingSessionId(null);
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt || sending) return;

    setSending(true);
    setPrompt('');

    // Optimistic preview bubble
    const tempId = `temp-${Date.now()}`;
    const optimisticUserMsg: ChatMessageItem = {
      id: tempId,
      sessionId: activeSessionId || 'pending',
      role: 'user',
      mode,
      content: cleanPrompt,
      generatedBlog: null,
      generatedImage: null,
      publishedBlogId: null,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUserMsg]);
    scrollToBottom();

    try {
      const res = await fetch('/api/admin/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: activeSessionId,
          mode,
          prompt: cleanPrompt,
          autoGenerateImage: mode === 'blog' ? autoGenerateImage : false,
          attachedCoverImage: mode === 'blog' ? attachedCoverImage : null,
          aspectRatio,
          category: selectedCategory,
        }),
      });

      const json = await res.json();

      if (res.status === 401) {
        router.push('/admin/login');
        return;
      }

      if (json.needsSetup) {
        router.replace(json.redirectTo || '/admin/ai');
        return;
      }

      if (!res.ok || !json.success) {
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        setPrompt(cleanPrompt);
        showToast('error', json.message || 'AI generation failed. Please try again.');
        return;
      }

      const newSessionId = json.session?.id || activeSessionId;
      if (newSessionId) {
        setActiveSessionId(newSessionId);
      }
      if (json.activeConfig) {
        setConfig((prev) =>
          prev
            ? {
                ...prev,
                textModel: json.activeConfig.textModel || prev.textModel,
                imageModel: json.activeConfig.imageModel || prev.imageModel,
              }
            : prev
        );
      }

      if (json.session?.title) {
        setActiveSessionTitle(json.session.title);
      }

      const savedAssistant: ChatMessageItem = json.assistantMessage;
      // Clear pre-attached cover image once applied to the generated blog draft
      if (mode === 'blog' && attachedCoverImage) {
        if (savedAssistant.generatedBlog && !savedAssistant.generatedBlog.image) {
          savedAssistant.generatedBlog.image = attachedCoverImage;
          savedAssistant.generatedImage = attachedCoverImage;
        }
        setAttachedCoverImage(null);
      }

      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempId),
        json.userMessage,
        savedAssistant,
      ]);

      if (json.warning) {
        showToast('warning', json.warning);
      }

      await fetchSessions();
      scrollToBottom();
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setPrompt(cleanPrompt);
      showToast('error', 'Network error while communicating with AI provider.');
    } finally {
      setSending(false);
    }
  };

  const handleGenerateCoverForDraft = async (msg: ChatMessageItem) => {
    if (!msg.generatedBlog || generatingImgForMsg) return;
    setGeneratingImgForMsg(msg.id);

    const imgPrompt =
      msg.generatedBlog.imagePrompt ||
      `Cinematic editorial photography visually illustrating "${msg.generatedBlog.title}" (${msg.generatedBlog.category}): ${msg.generatedBlog.excerpt.slice(0, 140)}, full-bleed, photorealistic, high resolution, no text`;

    try {
      const res = await fetch('/api/admin/ai/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: imgPrompt,
          aspectRatio: '16:9',
          messageId: msg.id,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        showToast('error', json.message || 'Failed to generate cover image.');
        return;
      }

      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== msg.id) return m;
          return {
            ...m,
            generatedImage: json.imageUrl,
            generatedBlog: m.generatedBlog
              ? { ...m.generatedBlog, image: json.imageUrl }
              : null,
          };
        })
      );
      const syncNote = msg.publishedBlogId ? ' Live blog page updated too!' : '';
      showToast(
        'success',
        json.usedFallback
          ? `Unique topic cover image generated (${json.modelUsed}).${syncNote}`
          : `AI cover image generated using ${json.modelUsed}!${syncNote}`
      );
      await fetchSessions();
    } catch {
      showToast('error', 'Network error while generating AI cover image.');
    } finally {
      setGeneratingImgForMsg(null);
    }
  };

  const handleUploadCoverImage = async (
    file: File | null,
    options: { target: 'card' | 'composer' | 'modal'; messageId?: string }
  ) => {
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast('error', 'Please select a valid image file (JPG, PNG, WEBP, GIF, or SVG).');
      return;
    }

    if (file.size > 12 * 1024 * 1024) {
      showToast('error', 'Image exceeds the 12 MB limit. Please upload a smaller image.');
      return;
    }

    if (options.target === 'card' && options.messageId) {
      setUploadingImgForMsg(options.messageId);
    } else if (options.target === 'composer') {
      setUploadingComposerCover(true);
    } else if (options.target === 'modal') {
      setModalUploadingImg(true);
    }

    try {
      const formData = new FormData();
      formData.append('file', file);
      if (options.messageId) {
        formData.append('messageId', options.messageId);
      }

      const res = await fetch('/api/admin/ai/upload-image', {
        method: 'POST',
        body: formData,
      });

      if (res.status === 401) {
        router.push('/admin/login');
        return;
      }

      const json = await res.json();
      if (!res.ok || !json.success || !json.imageUrl) {
        showToast('error', json.message || 'Failed to upload cover image.');
        return;
      }

      const uploadedUrl = json.imageUrl as string;

      if (options.target === 'composer') {
        setAttachedCoverImage(uploadedUrl);
        setAutoGenerateImage(false);
        showToast(
          'success',
          'Cover image uploaded! It will automatically attach to your next generated blog.'
        );
      } else if (options.target === 'card' && options.messageId) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === options.messageId
              ? {
                  ...m,
                  generatedImage: uploadedUrl,
                  generatedBlog: m.generatedBlog
                    ? { ...m.generatedBlog, image: uploadedUrl }
                    : null,
                }
              : m
          )
        );
        showToast('success', 'Cover image uploaded and saved to this blog draft!');
        await fetchSessions();
      } else if (options.target === 'modal') {
        setEditModal((prev) => (prev ? { ...prev, image: uploadedUrl } : null));
        if (options.messageId) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === options.messageId
                ? {
                    ...m,
                    generatedImage: uploadedUrl,
                    generatedBlog: m.generatedBlog
                      ? { ...m.generatedBlog, image: uploadedUrl }
                      : null,
                  }
                : m
            )
          );
        }
        showToast('success', 'Cover image uploaded! Ready to publish.');
      }
    } catch {
      showToast('error', 'Network error while uploading cover image.');
    } finally {
      if (options.target === 'card') {
        setUploadingImgForMsg(null);
      } else if (options.target === 'composer') {
        setUploadingComposerCover(false);
      } else if (options.target === 'modal') {
        setModalUploadingImg(false);
      }
    }
  };

  const handleQuickPublish = async (
    msg: ChatMessageItem,
    publishNow: boolean
  ) => {
    if (!msg.generatedBlog || publishingMsgId) return;
    setPublishingMsgId(msg.id);

    const blog = msg.generatedBlog;
    try {
      const res = await fetch('/api/admin/ai/publish-blog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messageId: msg.id,
          title: blog.title,
          slug: blog.slug,
          excerpt: blog.excerpt,
          content: blog.content,
          takeaways: blog.takeaways,
          image: blog.image || msg.generatedImage || '',
          imagePrompt: blog.imagePrompt || '',
          category: blog.category,
          readTime: blog.readTime,
          authorName: blog.authorName,
          authorRole: blog.authorRole,
          published: publishNow,
          featured: false,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        showToast('error', json.message || 'Failed to save blog article.');
        return;
      }

      const publishedImage = json.data?.image || blog.image || msg.generatedImage;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msg.id
            ? {
                ...m,
                publishedBlogId: json.data?.id || 'saved',
                generatedImage: publishedImage || m.generatedImage,
                generatedBlog: m.generatedBlog
                  ? { ...m.generatedBlog, image: publishedImage || m.generatedBlog.image }
                  : null,
              }
            : m
        )
      );

      showToast(
        'success',
        publishNow
          ? `"${blog.title}" is now LIVE on the Blog Page (/blogs)!`
          : `"${blog.title}" saved as a draft in Blogs CMS.`
      );
    } catch {
      showToast('error', 'Network error while publishing blog.');
    } finally {
      setPublishingMsgId(null);
    }
  };

  const openEditModal = (msg: ChatMessageItem) => {
    if (!msg.generatedBlog) return;
    const b = msg.generatedBlog;
    setEditModal({
      messageId: msg.id,
      title: b.title || '',
      slug: b.slug || '',
      excerpt: b.excerpt || '',
      content: b.content || '',
      takeawaysText: Array.isArray(b.takeaways) ? b.takeaways.join('\n') : '',
      category: b.category || 'Networking & Trust',
      readTime: b.readTime || '5 min read',
      authorName: b.authorName || 'GBN Executive Board',
      authorRole: b.authorRole || 'Global Business Network Leadership',
      image: b.image || msg.generatedImage || '',
      imagePrompt:
        b.imagePrompt ||
        `Cinematic editorial photography visually illustrating "${b.title}" (${b.category || 'Business'}): ${(b.excerpt || '').slice(0, 140)}, full-bleed, photorealistic`,
      published: true,
      featured: false,
    });
  };

  const handleModalGenerateImage = async () => {
    if (!editModal || modalGeneratingImg) return;
    setModalGeneratingImg(true);
    try {
      const res = await fetch('/api/admin/ai/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: editModal.imagePrompt || editModal.title,
          aspectRatio: '16:9',
          messageId: editModal.messageId,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        showToast('error', json.message || 'Image generation failed.');
        return;
      }
      setEditModal((prev) => (prev ? { ...prev, image: json.imageUrl } : null));
      setMessages((prev) =>
        prev.map((m) =>
          m.id === editModal.messageId
            ? {
                ...m,
                generatedImage: json.imageUrl,
                generatedBlog: m.generatedBlog
                  ? { ...m.generatedBlog, image: json.imageUrl }
                  : null,
              }
            : m
        )
      );
      showToast(
        'success',
        json.usedFallback
          ? `Unique topic cover image generated (${json.modelUsed})!`
          : `New AI cover image generated using ${json.modelUsed}!`
      );
    } catch {
      showToast('error', 'Network error while generating image.');
    } finally {
      setModalGeneratingImg(false);
    }
  };

  const handleModalPublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editModal || modalSaving) return;
    setModalSaving(true);

    const takeaways = editModal.takeawaysText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    try {
      const res = await fetch('/api/admin/ai/publish-blog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messageId: editModal.messageId,
          title: editModal.title,
          slug: editModal.slug,
          excerpt: editModal.excerpt,
          content: editModal.content,
          takeaways,
          image: editModal.image,
          imagePrompt: editModal.imagePrompt,
          category: editModal.category,
          readTime: editModal.readTime,
          authorName: editModal.authorName,
          authorRole: editModal.authorRole,
          published: editModal.published,
          featured: editModal.featured,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        showToast('error', json.message || 'Failed to publish blog article.');
        return;
      }

      const finalSavedImage = json.data?.image || editModal.image;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === editModal.messageId
            ? {
                ...m,
                publishedBlogId: json.data?.id || 'saved',
                generatedImage: finalSavedImage,
                generatedBlog: {
                  title: editModal.title,
                  slug: json.data?.slug || editModal.slug,
                  excerpt: editModal.excerpt,
                  content: editModal.content,
                  takeaways,
                  category: editModal.category,
                  readTime: editModal.readTime,
                  authorName: editModal.authorName,
                  authorRole: editModal.authorRole,
                  image: finalSavedImage,
                  imagePrompt: editModal.imagePrompt,
                },
              }
            : m
        )
      );

      setEditModal(null);
      showToast(
        'success',
        editModal.published
          ? 'Article published live to the Blog Page (/blogs)!'
          : 'Article saved as draft in Blogs CMS!'
      );
    } catch {
      showToast('error', 'Network error while saving article.');
    } finally {
      setModalSaving(false);
    }
  };

  const handleCopyUrl = (url: string) => {
    if (typeof window !== 'undefined') {
      const fullUrl = url.startsWith('http') || url.startsWith('data:')
        ? url
        : `${window.location.origin}${url}`;
      navigator.clipboard.writeText(fullUrl);
      setCopiedUrl(url);
      setTimeout(() => setCopiedUrl(null), 2000);
    }
  };

  const handleUseImageAsCover = (imageUrl: string) => {
    // Attach to latest blog draft in current session if one exists, otherwise keep queued for next blog
    const latestBlogMsg = [...messages]
      .reverse()
      .find((m) => m.role === 'assistant' && m.generatedBlog);

    if (latestBlogMsg) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === latestBlogMsg.id
            ? {
                ...m,
                generatedImage: imageUrl,
                generatedBlog: m.generatedBlog
                  ? { ...m.generatedBlog, image: imageUrl }
                  : null,
              }
            : m
        )
      );
      showToast(
        'success',
        `Attached image as cover for "${latestBlogMsg.generatedBlog?.title}". Click Publish or Edit to save!`
      );
    } else {
      setAttachedCoverImage(imageUrl);
      setMode('blog');
      showToast(
        'success',
        'Image attached! Now type a blog topic below and this image will be used as its cover.'
      );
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

  const filteredSessions = sessions.filter((s) => {
    if (!historySearch.trim()) return true;
    const q = historySearch.toLowerCase();
    return (
      s.title.toLowerCase().includes(q) ||
      s.lastMessagePreview.toLowerCase().includes(q)
    );
  });

  if (initializing) {
    return (
      <div className="min-h-screen bg-[#070b19] text-white flex flex-col items-center justify-center gap-4">
        <div className="w-12 h-12 rounded-2xl bg-[#c5a059]/10 border border-[#c5a059]/30 flex items-center justify-center">
          <Loader2 className="w-6 h-6 text-[#c5a059] animate-spin" />
        </div>
        <p className="text-xs uppercase tracking-widest text-slate-400 font-semibold">
          Launching GBN AI Studio...
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#070b19] text-white pt-20 pb-8 px-3 sm:px-6 lg:px-8 max-w-[1440px] mx-auto flex flex-col">
      {/* Top Admin Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between border-b border-slate-800 pb-4 mb-4 gap-3">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              AI Studio Active
            </span>
            {config && (
              <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-[#c5a059]/15 border border-[#c5a059]/40 text-[#f3d27a] font-mono font-semibold">
                {config.provider.toUpperCase()} &bull; {config.textModel} &bull; {config.keyHint}
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold font-serif text-[#c5a059] mt-1 flex items-center gap-2">
            <Sparkles size={24} />
            AI Blog &amp; Image Studio
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/ai?setup=true"
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 border border-[#c5a059]/40 text-[#f3d27a] hover:text-white text-xs font-semibold rounded-lg transition flex items-center gap-1.5"
          >
            <Settings size={13} />
            API Key &amp; Models
          </Link>
          <Link
            href="/blogs"
            target="_blank"
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white text-xs font-semibold rounded-lg transition flex items-center gap-1.5"
          >
            Live Blog Page <ExternalLink size={12} />
          </Link>
          <button
            onClick={() => setShowChangePassword(true)}
            className="px-3 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white text-xs font-semibold rounded-lg transition flex items-center gap-1.5"
          >
            <KeyRound size={13} className="text-[#c5a059]" />
            Password
          </button>
          <button
            onClick={handleLogout}
            disabled={loggingOut}
            className="px-3 py-2 bg-slate-900 hover:bg-red-950/60 border border-slate-800 hover:border-red-600/50 text-slate-300 hover:text-red-300 text-xs font-semibold rounded-lg transition disabled:opacity-50"
          >
            {loggingOut ? '...' : 'Sign Out'}
          </button>
        </div>
      </div>

      {/* Admin Module Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-800 mb-5 pb-3 overflow-x-auto">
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

      {/* Floating Fixed Toast Notification Banner (always visible regardless of scroll) */}
      {toast && (
        <div
          role="status"
          className={`fixed top-24 right-4 left-4 sm:left-auto z-50 max-w-lg p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 shadow-2xl backdrop-blur-md animate-in fade-in duration-200 ${
            toast.type === 'success'
              ? 'bg-emerald-950/95 border-emerald-500/80 text-emerald-100'
              : toast.type === 'warning'
                ? 'bg-amber-950/95 border-amber-500/80 text-amber-100'
                : 'bg-red-950/95 border-red-500/80 text-red-100'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {toast.type === 'success' ? (
              <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle
                size={16}
                className={
                  toast.type === 'warning'
                    ? 'text-amber-400 shrink-0'
                    : 'text-red-400 shrink-0'
                }
              />
            )}
            <span>{toast.text}</span>
          </div>
          <button
            onClick={() => setToast(null)}
            className="text-slate-300 hover:text-white p-0.5 shrink-0"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Mobile History Drawer Toggle (outside grid so it never stretches vertically) */}
      <div className="lg:hidden mb-3 flex items-center justify-between bg-slate-900/80 border border-slate-800 rounded-xl px-4 py-2.5">
        <button
          onClick={() => setMobileHistoryOpen((v) => !v)}
          className="flex items-center gap-2 text-xs font-bold text-slate-200"
        >
          <Menu size={16} className="text-[#c5a059]" />
          Chat History ({sessions.length})
        </button>
        <button
          onClick={handleStartNewChat}
          className="px-3 py-1.5 bg-[#c5a059] text-black rounded-lg text-[11px] font-bold flex items-center gap-1"
        >
          <Plus size={13} /> New Chat
        </button>
      </div>

      {/* Main Studio Shell: Left Chat History + Right Workspace */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-[620px]">

        {/* Left Sidebar — Persistent Chat History */}
        <aside
          className={`${
            mobileHistoryOpen ? 'flex' : 'hidden'
          } lg:flex lg:col-span-3 flex-col bg-slate-900/75 border border-slate-800 rounded-2xl overflow-hidden max-h-[760px]`}
        >
          <div className="p-4 border-b border-slate-800 space-y-3 bg-slate-950/60">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                <Clock size={13} className="text-[#c5a059]" />
                Chat History
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-semibold">
                {sessions.length}
              </span>
            </div>

            <button
              onClick={handleStartNewChat}
              className="w-full py-2.5 px-3 bg-gradient-to-r from-[#c5a059] to-[#d4af37] hover:from-[#d4af37] hover:to-[#e5c158] text-black font-bold text-xs uppercase tracking-wider rounded-xl transition flex items-center justify-center gap-1.5 shadow"
            >
              <Plus size={15} /> New Chat Session
            </button>

            <div className="relative">
              <Search
                size={13}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
              />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search past chats..."
                className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-lg pl-8 pr-3 py-2 text-xs text-white placeholder-slate-500 outline-none"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
            {filteredSessions.length === 0 ? (
              <div className="text-center py-10 px-3 text-slate-500 text-xs">
                {sessions.length === 0
                  ? 'No chat history yet. Generate your first blog or image to start!'
                  : 'No chats match your search.'}
              </div>
            ) : (
              filteredSessions.map((session) => {
                const isActive = session.id === activeSessionId;
                const isRenaming = renamingSessionId === session.id;

                return (
                  <div
                    key={session.id}
                    onClick={() => {
                      if (!isRenaming) loadSessionMessages(session.id);
                    }}
                    className={`group p-3 rounded-xl border cursor-pointer transition-all ${
                      isActive
                        ? 'bg-[#c5a059]/12 border-[#c5a059]/60 shadow-sm'
                        : 'bg-slate-950/60 border-slate-800/80 hover:border-slate-700 hover:bg-slate-900/80'
                    }`}
                  >
                    {isRenaming ? (
                      <div
                        className="flex items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          value={renameText}
                          onChange={(e) => setRenameText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSaveRename(session.id);
                            if (e.key === 'Escape') setRenamingSessionId(null);
                          }}
                          autoFocus
                          className="flex-1 min-w-0 bg-slate-950 border border-[#c5a059] rounded px-2 py-1 text-xs text-white outline-none"
                        />
                        <button
                          onClick={() => handleSaveRename(session.id)}
                          className="p-1 text-emerald-400 hover:text-emerald-300"
                        >
                          <Check size={14} />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <h3
                            className={`text-xs font-bold leading-snug line-clamp-1 ${
                              isActive ? 'text-[#f3d27a]' : 'text-slate-100'
                            }`}
                          >
                            {session.title}
                          </h3>
                          <div className="flex items-center gap-0.5 shrink-0 opacity-70 group-hover:opacity-100">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setRenamingSessionId(session.id);
                                setRenameText(session.title);
                              }}
                              title="Rename chat"
                              className="p-1 text-slate-400 hover:text-white rounded"
                            >
                              <Edit2 size={11} />
                            </button>
                            <button
                              onClick={(e) => handleDeleteSession(e, session.id)}
                              title="Delete chat"
                              className="p-1 text-slate-400 hover:text-red-400 rounded"
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </div>

                        <p className="text-[11px] text-slate-400 line-clamp-1 mt-1">
                          {session.lastMessagePreview}
                        </p>

                        <div className="flex items-center justify-between mt-2 text-[10px] text-slate-500">
                          <div className="flex items-center gap-1.5">
                            {session.hasBlog && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#c5a059]/15 text-[#c5a059] font-semibold">
                                <FileText size={9} /> Blog
                              </span>
                            )}
                            {session.hasImage && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-400 font-semibold">
                                <ImageIcon size={9} /> Image
                              </span>
                            )}
                            <span>{session.messageCount} msgs</span>
                          </div>
                          <span>{formatRelativeTime(session.updatedAt)}</span>
                        </div>
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Main Panel — Chat Canvas & Composer */}
        <main className="lg:col-span-9 flex flex-col bg-slate-900/70 border border-slate-800 rounded-2xl overflow-hidden max-h-[760px]">
          {/* Active Chat Subheader */}
          <div className="px-5 py-3.5 border-b border-slate-800 bg-slate-950/70 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white truncate">
                {activeSessionTitle}
              </h2>
              <p className="text-[11px] text-slate-400">
                {activeSessionId
                  ? 'All prompts, blog drafts & AI images in this thread are saved automatically.'
                  : 'Start a new conversation to generate blog articles or bespoke AI visuals.'}
              </p>
            </div>
            <div className="hidden sm:flex items-center gap-2 shrink-0 text-[11px] text-slate-400">
              <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 font-mono">
                Img Model: <strong className="text-slate-200">{config?.imageModel}</strong>
              </span>
            </div>
          </div>

          {/* Messages Scroll Area */}
          <div
            ref={messagesContainerRef}
            className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5"
          >
            {loadingSession ? (
              <div className="flex flex-col items-center justify-center py-20 gap-3 text-slate-400">
                <Loader2 size={26} className="animate-spin text-[#c5a059]" />
                <span className="text-xs">Loading conversation history...</span>
              </div>
            ) : messages.length === 0 ? (
              <div className="max-w-2xl mx-auto py-8 text-center space-y-6">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-[#c5a059]/25 to-[#c5a059]/5 border border-[#c5a059]/40 flex items-center justify-center text-[#f3d27a] shadow-lg">
                  <Sparkles size={26} />
                </div>
                <div>
                  <h3 className="text-2xl font-serif font-bold text-white">
                    What would you like to create for GBN Circle?
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-400 mt-2 max-w-lg mx-auto leading-relaxed">
                    Generate complete executive blog articles ready for <code className="text-[#c5a059]">/blogs</code>, create custom AI cover photography, or brainstorm ideas — every session is saved to your chat history.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left pt-2">
                  {QUICK_STARTERS.map((item, idx) => (
                    <button
                      key={idx}
                      onClick={() => {
                        setMode(item.mode);
                        setPrompt(item.prompt);
                      }}
                      className="p-4 rounded-xl bg-slate-950/90 hover:bg-slate-950 border border-slate-800 hover:border-[#c5a059]/60 transition-all text-left group"
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xs font-bold text-white group-hover:text-[#f3d27a] transition">
                          {item.title}
                        </span>
                        <span
                          className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded ${
                            item.mode === 'blog'
                              ? 'bg-[#c5a059]/20 text-[#f3d27a]'
                              : item.mode === 'image'
                                ? 'bg-emerald-950 text-emerald-400'
                                : 'bg-blue-950 text-blue-300'
                          }`}
                        >
                          {item.mode}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400">{item.subtitle}</p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                const isUser = msg.role === 'user';
                const isExpanded = Boolean(expandedDraftIds[msg.id]);

                if (isUser) {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-2xl bg-gradient-to-br from-[#c5a059]/20 to-slate-950 border border-[#c5a059]/40 rounded-2xl rounded-tr-sm px-4 py-3 shadow">
                        <div className="flex items-center justify-between gap-4 mb-1.5">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#f3d27a] flex items-center gap-1">
                            {msg.mode === 'image' ? (
                              <>
                                <ImageIcon size={10} /> Image Prompt
                              </>
                            ) : msg.mode === 'chat' ? (
                              <>
                                <MessageSquare size={10} /> Admin Chat
                              </>
                            ) : (
                              <>
                                <FileText size={10} /> Blog Request
                              </>
                            )}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {formatRelativeTime(msg.createdAt)}
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm text-white whitespace-pre-wrap leading-relaxed">
                          {msg.content}
                        </p>
                      </div>
                    </div>
                  );
                }

                // Assistant message
                const blog = msg.generatedBlog;
                const coverImg = blog?.image || msg.generatedImage;
                const paragraphs = blog
                  ? blog.content
                      .split('\n\n')
                      .map((p) => p.trim())
                      .filter(Boolean)
                  : [];

                return (
                  <div key={msg.id} className="flex justify-start">
                    <div className="w-full max-w-3xl space-y-3">
                      {/* Assistant commentary bubble */}
                      <div className="bg-slate-950/90 border border-slate-800 rounded-2xl rounded-tl-sm px-4 py-3.5 shadow">
                        <div className="flex items-center justify-between gap-3 mb-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#c5a059] flex items-center gap-1.5">
                            <Sparkles size={11} /> GBN AI Studio
                          </span>
                          <span className="text-[10px] text-slate-500">
                            {formatRelativeTime(msg.createdAt)}
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm text-slate-200 whitespace-pre-wrap leading-relaxed">
                          {msg.content}
                        </p>
                      </div>

                      {/* Rich Generated Blog Draft Card */}
                      {blog && (
                        <div className="bg-[#0b1021] border border-[#c5a059]/40 rounded-2xl overflow-hidden shadow-xl">
                          {/* Cover Image Banner */}
                          <div className="relative h-52 sm:h-64 w-full bg-slate-950 border-b border-slate-800 overflow-hidden">
                            {coverImg ? (
                              <>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={coverImg}
                                  alt={blog.title}
                                  className="w-full h-full object-cover"
                                />
                                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                                <div className="absolute top-3 right-3 flex items-center gap-2">
                                  <button
                                    onClick={() => setLightboxImage(coverImg)}
                                    className="p-2 rounded-lg bg-black/70 hover:bg-black text-white border border-white/20 transition"
                                    title="Zoom image"
                                  >
                                    <Maximize2 size={13} />
                                  </button>
                                  <a
                                    href={coverImg}
                                    download={`${blog.slug || 'gbn-blog-cover'}.png`}
                                    className="p-2 rounded-lg bg-black/70 hover:bg-black text-white border border-white/20 transition"
                                    title="Download cover image"
                                  >
                                    <Download size={13} />
                                  </a>
                                  <label
                                    className={`px-2.5 py-1.5 rounded-lg bg-black/75 hover:bg-black text-white border border-white/25 text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer ${
                                      uploadingImgForMsg === msg.id ? 'opacity-50 pointer-events-none' : ''
                                    }`}
                                    title="Upload your own cover image"
                                  >
                                    {uploadingImgForMsg === msg.id ? (
                                      <Loader2 size={12} className="animate-spin" />
                                    ) : (
                                      <Upload size={12} />
                                    )}
                                    Upload Image
                                    <input
                                      type="file"
                                      accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml"
                                      className="hidden"
                                      onChange={(e) => {
                                        const file = e.target.files?.[0] || null;
                                        e.target.value = '';
                                        handleUploadCoverImage(file, {
                                          target: 'card',
                                          messageId: msg.id,
                                        });
                                      }}
                                    />
                                  </label>
                                  <button
                                    onClick={() => handleGenerateCoverForDraft(msg)}
                                    disabled={generatingImgForMsg === msg.id}
                                    className="px-2.5 py-1.5 rounded-lg bg-black/75 hover:bg-black text-[#f3d27a] border border-[#c5a059]/50 text-[11px] font-semibold flex items-center gap-1 transition disabled:opacity-50"
                                  >
                                    {generatingImgForMsg === msg.id ? (
                                      <Loader2 size={12} className="animate-spin" />
                                    ) : (
                                      <RefreshCw size={12} />
                                    )}
                                    Regenerate Image
                                  </button>
                                </div>
                              </>
                            ) : (
                              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-slate-950 via-[#0d1429] to-slate-950">
                                <ImageIcon size={32} className="text-[#c5a059]/60 mb-2" />
                                <p className="text-xs font-semibold text-slate-300">
                                  No cover image attached yet
                                </p>
                                <p className="text-[11px] text-slate-500 mt-1 max-w-md line-clamp-2">
                                  Upload your own image directly or generate one with AI.
                                </p>
                                <div className="mt-3 flex flex-wrap items-center justify-center gap-2.5">
                                  <label
                                    className={`px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-[#c5a059]/50 text-white font-bold text-xs rounded-lg flex items-center gap-1.5 transition shadow cursor-pointer ${
                                      uploadingImgForMsg === msg.id ? 'opacity-50 pointer-events-none' : ''
                                    }`}
                                  >
                                    {uploadingImgForMsg === msg.id ? (
                                      <>
                                        <Loader2 size={13} className="animate-spin text-[#c5a059]" />
                                        Uploading...
                                      </>
                                    ) : (
                                      <>
                                        <Upload size={13} className="text-[#c5a059]" />
                                        Upload Cover Image
                                      </>
                                    )}
                                    <input
                                      type="file"
                                      accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml"
                                      className="hidden"
                                      onChange={(e) => {
                                        const file = e.target.files?.[0] || null;
                                        e.target.value = '';
                                        handleUploadCoverImage(file, {
                                          target: 'card',
                                          messageId: msg.id,
                                        });
                                      }}
                                    />
                                  </label>
                                  <button
                                    onClick={() => handleGenerateCoverForDraft(msg)}
                                    disabled={generatingImgForMsg === msg.id}
                                    className="px-4 py-2 bg-[#c5a059] hover:bg-[#d4af37] text-black font-bold text-xs rounded-lg flex items-center gap-1.5 transition shadow disabled:opacity-50"
                                  >
                                    {generatingImgForMsg === msg.id ? (
                                      <>
                                        <Loader2 size={13} className="animate-spin" />
                                        Generating AI Cover...
                                      </>
                                    ) : (
                                      <>
                                        <Wand2 size={13} />
                                        Generate AI Cover Image
                                      </>
                                    )}
                                  </button>
                                </div>
                              </div>
                            )}

                            {/* Category & Published badges bottom-left */}
                            <div className="absolute bottom-3 left-4 right-4 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="px-2.5 py-1 rounded bg-[#c5a059] text-black text-[10px] font-bold uppercase tracking-wider shadow">
                                  {blog.category}
                                </span>
                                <span className="px-2 py-1 rounded bg-black/75 border border-white/15 text-slate-200 text-[10px] font-medium">
                                  {blog.readTime}
                                </span>
                              </div>
                              {msg.publishedBlogId && (
                                <span className="px-2.5 py-1 rounded-full bg-emerald-600 text-white text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 shadow">
                                  <CheckCircle2 size={11} /> Saved to Blogs
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Article Body Preview */}
                          <div className="p-5 sm:p-6 space-y-4">
                            <div>
                              <h3 className="text-xl sm:text-2xl font-serif font-bold text-white leading-snug">
                                {blog.title}
                              </h3>
                              <p className="text-xs text-[#c5a059] mt-1 font-medium">
                                By {blog.authorName} &mdash; {blog.authorRole}
                              </p>
                              <p className="text-xs sm:text-sm text-slate-300 mt-3 leading-relaxed">
                                {blog.excerpt}
                              </p>
                            </div>

                            {/* Executive Takeaways */}
                            {blog.takeaways && blog.takeaways.length > 0 && (
                              <div className="p-4 rounded-xl bg-slate-950/80 border border-[#c5a059]/25 space-y-2">
                                <p className="text-[10px] font-bold uppercase tracking-widest text-[#c5a059]">
                                  Executive Takeaways
                                </p>
                                <ul className="space-y-1.5">
                                  {blog.takeaways.map((point, i) => (
                                    <li
                                      key={i}
                                      className="text-xs text-slate-200 flex items-start gap-2 leading-relaxed"
                                    >
                                      <span className="text-[#c5a059] font-bold">&bull;</span>
                                      <span>{point}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}

                            {/* Expandable Full Content */}
                            <div className="border-t border-slate-800 pt-3">
                              <button
                                onClick={() =>
                                  setExpandedDraftIds((prev) => ({
                                    ...prev,
                                    [msg.id]: !prev[msg.id],
                                  }))
                                }
                                className="text-xs font-semibold text-[#c5a059] hover:text-[#f3d27a] flex items-center gap-1.5 transition"
                              >
                                {isExpanded ? (
                                  <>
                                    <ChevronUp size={14} /> Hide Full Article ({paragraphs.length} paragraphs)
                                  </>
                                ) : (
                                  <>
                                    <ChevronDown size={14} /> Read Full Generated Article ({paragraphs.length} paragraphs)
                                  </>
                                )}
                              </button>

                              {isExpanded && (
                                <div className="mt-4 space-y-3 text-xs sm:text-sm text-slate-200 leading-relaxed border-l-2 border-[#c5a059]/40 pl-4">
                                  {paragraphs.map((para, idx) => (
                                    <p key={idx}>{para}</p>
                                  ))}
                                </div>
                              )}
                            </div>

                            {/* Action Footer */}
                            <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  onClick={() => openEditModal(msg)}
                                  className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold flex items-center gap-1.5 transition"
                                >
                                  <Edit2 size={13} className="text-[#c5a059]" />
                                  Edit Before Publishing
                                </button>
                                <label
                                  className={`px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-[#c5a059]/50 text-slate-200 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                                    uploadingImgForMsg === msg.id ? 'opacity-50 pointer-events-none' : ''
                                  }`}
                                >
                                  {uploadingImgForMsg === msg.id ? (
                                    <Loader2 size={13} className="animate-spin text-[#c5a059]" />
                                  ) : (
                                    <Upload size={13} className="text-[#c5a059]" />
                                  )}
                                  {coverImg ? 'Replace Cover' : 'Upload Cover'}
                                  <input
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml"
                                    className="hidden"
                                    onChange={(e) => {
                                      const file = e.target.files?.[0] || null;
                                      e.target.value = '';
                                      handleUploadCoverImage(file, {
                                        target: 'card',
                                        messageId: msg.id,
                                      });
                                    }}
                                  />
                                </label>
                                {!coverImg && (
                                  <button
                                    onClick={() => handleGenerateCoverForDraft(msg)}
                                    disabled={generatingImgForMsg === msg.id}
                                    className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-[#c5a059]/40 text-[#f3d27a] text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-50"
                                  >
                                    {generatingImgForMsg === msg.id ? (
                                      <Loader2 size={13} className="animate-spin" />
                                    ) : (
                                      <ImageIcon size={13} />
                                    )}
                                    Generate Cover
                                  </button>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                {msg.publishedBlogId ? (
                                  <>
                                    <Link
                                      href="/blogs"
                                      target="_blank"
                                      className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 transition shadow"
                                    >
                                      View on /blogs <ExternalLink size={12} />
                                    </Link>
                                    <Link
                                      href="/admin/blogs"
                                      className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition"
                                    >
                                      Manage in Blogs CMS
                                    </Link>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      onClick={() => handleQuickPublish(msg, false)}
                                      disabled={publishingMsgId === msg.id}
                                      className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-50"
                                    >
                                      <BookmarkCheck size={13} />
                                      Save Draft
                                    </button>
                                    <button
                                      onClick={() => handleQuickPublish(msg, true)}
                                      disabled={publishingMsgId === msg.id}
                                      className="px-4 py-2 rounded-lg bg-gradient-to-r from-[#c5a059] to-[#d4af37] hover:from-[#d4af37] hover:to-[#e5c158] text-black font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 shadow transition disabled:opacity-50"
                                    >
                                      {publishingMsgId === msg.id ? (
                                        <Loader2 size={13} className="animate-spin" />
                                      ) : (
                                        <SendHorizontal size={13} />
                                      )}
                                      Publish to Blog Page
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Standalone Generated Image Card (when mode === 'image') */}
                      {!blog && msg.generatedImage && (
                        <div className="bg-[#0b1021] border border-emerald-700/40 rounded-2xl overflow-hidden shadow-xl max-w-xl">
                          <div className="relative bg-slate-950">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={msg.generatedImage}
                              alt="AI Generated Visual"
                              className="w-full max-h-[420px] object-contain cursor-zoom-in"
                              onClick={() => setLightboxImage(msg.generatedImage)}
                            />
                          </div>
                          <div className="p-3.5 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-950/70">
                            <div className="flex items-center gap-2">
                              <a
                                href={msg.generatedImage}
                                download={`gbn-ai-image-${msg.id.slice(-6)}.png`}
                                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold flex items-center gap-1.5 transition"
                              >
                                <Download size={13} /> Download
                              </a>
                              <button
                                onClick={() => handleCopyUrl(msg.generatedImage!)}
                                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition"
                              >
                                {copiedUrl === msg.generatedImage ? (
                                  <>
                                    <Check size={13} className="text-emerald-400" /> Copied!
                                  </>
                                ) : (
                                  <>
                                    <Copy size={13} /> Copy URL
                                  </>
                                )}
                              </button>
                            </div>
                            <button
                              onClick={() => handleUseImageAsCover(msg.generatedImage!)}
                              className="px-3.5 py-1.5 rounded-lg bg-[#c5a059] hover:bg-[#d4af37] text-black text-xs font-bold flex items-center gap-1.5 transition shadow"
                            >
                              <FileText size={13} /> Use as Blog Cover
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {/* Live Generating Indicator */}
            {sending && (
              <div className="flex justify-start">
                <div className="bg-slate-950 border border-[#c5a059]/35 rounded-2xl px-4 py-3 flex items-center gap-3 text-xs text-slate-200 shadow">
                  <Loader2 size={16} className="animate-spin text-[#c5a059]" />
                  <span>
                    {mode === 'image'
                      ? 'Generating high-resolution AI image...'
                      : mode === 'blog' && autoGenerateImage
                        ? 'Drafting executive blog article and generating cover image...'
                        : mode === 'blog'
                          ? 'Drafting executive blog article for GBN Circle...'
                          : 'Thinking...'}
                  </span>
                </div>
              </div>
            )}

          </div>

          {/* Bottom Composer Dock */}
          <div className="p-3.5 sm:p-4 border-t border-slate-800 bg-slate-950/90 space-y-3">
            {/* Attached cover image indicator */}
            {attachedCoverImage && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-950/50 border border-emerald-700/50 text-xs">
                <div className="flex items-center gap-2.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={attachedCoverImage}
                    alt="Attached cover"
                    className="w-10 h-7 rounded object-cover border border-emerald-500/40"
                  />
                  <span className="text-emerald-200 font-medium">
                    Cover image attached — will be applied as cover for the next blog draft.
                  </span>
                </div>
                <button
                  onClick={() => setAttachedCoverImage(null)}
                  className="text-slate-400 hover:text-white p-1"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {/* Mode Switcher + Contextual Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="inline-flex items-center p-1 rounded-xl bg-slate-900 border border-slate-800">
                <button
                  type="button"
                  onClick={() => setMode('blog')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                    mode === 'blog'
                      ? 'bg-[#c5a059] text-black shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <FileText size={13} /> Generate Blog
                </button>
                <button
                  type="button"
                  onClick={() => setMode('image')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                    mode === 'image'
                      ? 'bg-emerald-500 text-black shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <ImageIcon size={13} /> Generate Image
                </button>
                <button
                  type="button"
                  onClick={() => setMode('chat')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                    mode === 'chat'
                      ? 'bg-blue-500 text-white shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <MessageSquare size={13} /> AI Chat
                </button>
              </div>

              {/* Contextual Options */}
              {mode === 'blog' && (
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <select
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value)}
                    className="bg-slate-900 border border-slate-800 focus:border-[#c5a059] rounded-lg px-2.5 py-1.5 text-xs text-slate-200 outline-none"
                    title="Target blog category"
                  >
                    {BLOG_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat === 'Auto' ? 'Category: Auto-Detect' : cat}
                      </option>
                    ))}
                  </select>
                  <label
                    className={`px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-[#c5a059]/60 text-slate-200 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                      uploadingComposerCover ? 'opacity-50 pointer-events-none' : ''
                    }`}
                    title="Upload a cover image from your computer to attach to the next blog"
                  >
                    {uploadingComposerCover ? (
                      <Loader2 size={12} className="animate-spin text-[#c5a059]" />
                    ) : (
                      <Upload size={12} className="text-[#c5a059]" />
                    )}
                    <span>{uploadingComposerCover ? 'Uploading...' : 'Upload Cover'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0] || null;
                        e.target.value = '';
                        handleUploadCoverImage(file, { target: 'composer' });
                      }}
                    />
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-slate-300 select-none">
                    <input
                      type="checkbox"
                      checked={autoGenerateImage}
                      onChange={(e) => setAutoGenerateImage(e.target.checked)}
                      className="h-3.5 w-3.5 rounded accent-[#c5a059]"
                    />
                    <span>Auto-generate cover image</span>
                  </label>
                </div>
              )}

              {mode === 'image' && (
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-slate-400 text-[11px]">Aspect:</span>
                  {(['16:9', '1:1', '4:3', '9:16'] as AspectRatio[]).map((ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => setAspectRatio(ratio)}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold border transition ${
                        aspectRatio === ratio
                          ? 'bg-emerald-950 border-emerald-500 text-emerald-300'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {ratio}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Prompt Input & Send Button */}
            <form onSubmit={handleSend} className="flex items-end gap-2.5">
              <textarea
                rows={2}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder={
                  mode === 'blog'
                    ? 'Describe the blog article topic or ask to refine the draft above (e.g. "Write a blog on India-Georgia trade opportunities" or "Add a paragraph about tax advantages")...'
                    : mode === 'image'
                      ? 'Describe the image you want to generate (e.g. "Minimalist luxury executive summit stage with warm gold lighting and dark marble")...'
                      : 'Ask AI to brainstorm blog topics, headlines, outlines, or executive messaging...'
                }
                disabled={sending}
                className="flex-1 bg-slate-900 border border-slate-800 focus:border-[#c5a059] rounded-xl px-4 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 outline-none resize-none leading-relaxed disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={sending || !prompt.trim()}
                className="px-5 py-3 bg-gradient-to-r from-[#c5a059] to-[#d4af37] hover:from-[#d4af37] hover:to-[#e5c158] text-black font-bold text-xs uppercase tracking-wider rounded-xl shadow-lg transition flex items-center gap-2 shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {sending ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Send size={15} />
                )}
                <span className="hidden sm:inline">
                  {mode === 'image' ? 'Generate' : mode === 'blog' ? 'Write Blog' : 'Send'}
                </span>
              </button>
            </form>
          </div>
        </main>
      </div>

      {/* Edit Before Publishing Modal */}
      {editModal && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-[#c5a059]/40 rounded-2xl w-full max-w-3xl shadow-2xl my-8 overflow-hidden">
            <div className="px-6 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText size={16} className="text-[#c5a059]" />
                <h3 className="font-bold text-sm text-white">
                  Review, Edit &amp; Publish Blog Article
                </h3>
              </div>
              <button
                onClick={() => setEditModal(null)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X size={18} />
              </button>
            </div>

            <form
              onSubmit={handleModalPublish}
              className="p-6 space-y-4 text-xs max-h-[80vh] overflow-y-auto"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-slate-400 font-semibold mb-1">
                    Article Title *
                  </label>
                  <input
                    required
                    type="text"
                    value={editModal.title}
                    onChange={(e) =>
                      setEditModal({ ...editModal, title: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-lg px-3 py-2 text-white outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 font-semibold mb-1">
                    Category
                  </label>
                  <select
                    value={editModal.category}
                    onChange={(e) =>
                      setEditModal({ ...editModal, category: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-lg px-3 py-2 text-white outline-none"
                  >
                    {BLOG_CATEGORIES.filter((c) => c !== 'Auto').map((cat) => (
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
                    value={editModal.readTime}
                    onChange={(e) =>
                      setEditModal({ ...editModal, readTime: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-lg px-3 py-2 text-white outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 font-semibold mb-1">
                    Author Name
                  </label>
                  <input
                    type="text"
                    value={editModal.authorName}
                    onChange={(e) =>
                      setEditModal({ ...editModal, authorName: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-lg px-3 py-2 text-white outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 font-semibold mb-1">
                    Author Role
                  </label>
                  <input
                    type="text"
                    value={editModal.authorRole}
                    onChange={(e) =>
                      setEditModal({ ...editModal, authorRole: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-lg px-3 py-2 text-white outline-none"
                  />
                </div>
              </div>

              {/* Cover Image + Upload / Regenerate inside modal */}
              <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-slate-300 font-semibold">
                    Blog Cover Image
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      className={`px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-[#c5a059]/50 text-white font-bold text-[11px] flex items-center gap-1.5 transition cursor-pointer ${
                        modalUploadingImg ? 'opacity-50 pointer-events-none' : ''
                      }`}
                    >
                      {modalUploadingImg ? (
                        <Loader2 size={12} className="animate-spin text-[#c5a059]" />
                      ) : (
                        <Upload size={12} className="text-[#c5a059]" />
                      )}
                      {modalUploadingImg ? 'Uploading...' : 'Upload Image'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0] || null;
                          e.target.value = '';
                          handleUploadCoverImage(file, {
                            target: 'modal',
                            messageId: editModal.messageId,
                          });
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={handleModalGenerateImage}
                      disabled={modalGeneratingImg}
                      className="px-3 py-1.5 rounded-lg bg-[#c5a059] hover:bg-[#d4af37] text-black font-bold text-[11px] flex items-center gap-1.5 transition disabled:opacity-50"
                    >
                      {modalGeneratingImg ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Wand2 size={12} />
                      )}
                      {modalGeneratingImg ? 'Generating...' : 'Generate New AI Image'}
                    </button>
                  </div>
                </div>

                {editModal.image && (
                  <div className="relative h-40 w-full rounded-lg overflow-hidden border border-slate-800 bg-slate-900">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={editModal.image}
                      alt="Cover preview"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      Image URL
                    </label>
                    <input
                      type="text"
                      value={editModal.image}
                      placeholder="Leave blank to auto-generate a unique topic cover on publish"
                      onChange={(e) =>
                        setEditModal({ ...editModal, image: e.target.value })
                      }
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-white font-mono text-[11px] outline-none placeholder-slate-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      AI Image Prompt (for regeneration)
                    </label>
                    <input
                      type="text"
                      value={editModal.imagePrompt}
                      onChange={(e) =>
                        setEditModal({ ...editModal, imagePrompt: e.target.value })
                      }
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-200 text-[11px] outline-none"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">
                  Excerpt (Card Summary) *
                </label>
                <textarea
                  required
                  rows={2}
                  value={editModal.excerpt}
                  onChange={(e) =>
                    setEditModal({ ...editModal, excerpt: e.target.value })
                  }
                  className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-lg px-3 py-2 text-white outline-none resize-none"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">
                  Executive Takeaways (One per line)
                </label>
                <textarea
                  rows={3}
                  value={editModal.takeawaysText}
                  onChange={(e) =>
                    setEditModal({ ...editModal, takeawaysText: e.target.value })
                  }
                  className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-lg px-3 py-2 text-white outline-none resize-none"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">
                  Full Article Content (Separate paragraphs with a blank line) *
                </label>
                <textarea
                  required
                  rows={8}
                  value={editModal.content}
                  onChange={(e) =>
                    setEditModal({ ...editModal, content: e.target.value })
                  }
                  className="w-full bg-slate-950 border border-slate-800 focus:border-[#c5a059] rounded-lg px-3 py-2 text-white outline-none leading-relaxed"
                />
              </div>

              <div className="flex flex-wrap items-center gap-6 pt-2">
                <label className="flex items-center gap-2 cursor-pointer text-slate-200 font-semibold">
                  <input
                    type="checkbox"
                    checked={editModal.published}
                    onChange={(e) =>
                      setEditModal({ ...editModal, published: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#c5a059]"
                  />
                  Publish Live Immediately on /blogs
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-slate-200 font-semibold">
                  <input
                    type="checkbox"
                    checked={editModal.featured}
                    onChange={(e) =>
                      setEditModal({ ...editModal, featured: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#c5a059]"
                  />
                  <Star size={13} className="text-[#c5a059]" /> Mark as Featured Article
                </label>
              </div>

              <div className="pt-4 border-t border-slate-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditModal(null)}
                  className="px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={modalSaving}
                  className="px-6 py-2.5 rounded-lg bg-gradient-to-r from-[#c5a059] to-[#d4af37] hover:from-[#d4af37] hover:to-[#e5c158] text-black font-bold uppercase tracking-wider shadow transition flex items-center gap-2 disabled:opacity-50"
                >
                  {modalSaving && <Loader2 size={14} className="animate-spin" />}
                  {editModal.published ? 'Publish to Blog Page' : 'Save as Draft'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Fullscreen Image Lightbox */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4 cursor-zoom-out"
        >
          <button
            onClick={() => setLightboxImage(null)}
            className="absolute top-5 right-5 w-10 h-10 rounded-full bg-slate-900 border border-slate-700 text-white flex items-center justify-center hover:bg-slate-800"
          >
            <X size={20} />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightboxImage}
            alt="Full preview"
            className="max-w-full max-h-[88vh] rounded-xl shadow-2xl border border-slate-800"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      <ChangePasswordModal
        isOpen={showChangePassword}
        onClose={() => setShowChangePassword(false)}
      />
    </div>
  );
}
