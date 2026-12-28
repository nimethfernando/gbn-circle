import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdminAuth } from '@/lib/aiConfigHelper';
import { GeneratedBlogDraft } from '@/lib/aiProviders';
import {
  cleanHeadline,
  deriveTags,
  estimateReadTime,
  generateCoverImageWithFailover,
  generateUniqueBlogSlug,
  sanitizeHumanProse,
} from '@/lib/editorialEngine';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    if (!(await requireAdminAuth())) {
      return NextResponse.json(
        { success: false, message: 'Administrative authentication required' },
        { status: 401 }
      );
    }

    const body = await req.json();
    const {
      blogId,
      messageId,
      title,
      slug: customSlug,
      excerpt,
      content,
      takeaways,
      tags,
      faqItems,
      image,
      imagePrompt,
      category = 'Networking & Trust',
      readTime,
      authorName = 'GBN Executive Board',
      authorRole = 'Global Business Network Leadership',
      published = true,
      featured = false,
    } = body;

    if (!title?.trim() || !excerpt?.trim() || !content?.trim()) {
      return NextResponse.json(
        {
          success: false,
          message: 'Title, excerpt, and article content are required to publish.',
        },
        { status: 400 }
      );
    }

    const cleanedTitle = cleanHeadline(title);
    const cleanedExcerpt = sanitizeHumanProse(excerpt, false);
    const cleanedContent = sanitizeHumanProse(content, true);
    const cleanedCategory = String(category).trim() || 'Networking & Trust';
    const computedReadTime =
      typeof readTime === 'string' && readTime.trim()
        ? readTime.trim()
        : estimateReadTime(cleanedContent);

    const uniqueSlug = await generateUniqueBlogSlug(
      customSlug?.trim() || cleanedTitle,
      typeof blogId === 'string' ? blogId : undefined
    );

    let formattedTakeaways: string | null = null;
    let takeawaysList: string[] = [];
    if (Array.isArray(takeaways)) {
      takeawaysList = takeaways
        .map((t) => sanitizeHumanProse(String(t), false).replace(/^[•\-*]\s*/, '').trim())
        .filter(Boolean);
    } else if (typeof takeaways === 'string' && takeaways.trim()) {
      takeawaysList = takeaways
        .split('\n')
        .map((t) => sanitizeHumanProse(t, false).replace(/^[•\-*]\s*/, '').trim())
        .filter(Boolean);
    }
    if (takeawaysList.length > 0) {
      formattedTakeaways = JSON.stringify(takeawaysList);
    }

    let rawTags: string[] = [];
    if (Array.isArray(tags)) {
      rawTags = tags.map((t) => String(t));
    } else if (typeof tags === 'string' && tags.trim()) {
      rawTags = tags.split(',').map((t) => t.trim());
    }
    const finalTags = deriveTags(cleanedTitle, cleanedCategory, rawTags);

    let finalImage = typeof image === 'string' ? image.trim() : '';

    // If no cover image was attached, automatically generate a bespoke topic visual (with 4-tier SVG guarantee)
    if (!finalImage) {
      const topicPrompt =
        typeof imagePrompt === 'string' && imagePrompt.trim()
          ? imagePrompt.trim()
          : `Editorial photography representing "${cleanedTitle}" (${cleanedCategory}): ${cleanedExcerpt.slice(0, 140)}. Authentic real-world scene, dramatic lighting, full-bleed, no text`;

      const generated = await generateCoverImageWithFailover({
        prompt: topicPrompt,
        title: cleanedTitle,
        category: cleanedCategory,
        aspectRatio: '16:9',
      });
      finalImage = generated.imageUrl;
    }

    let formattedFaqItems: string | null = null;
    if (Array.isArray(faqItems) && faqItems.length > 0) {
      const cleanedFaqs = faqItems
        .filter((f: { question?: string; answer?: string }) => f?.question && f?.answer)
        .map((f: { question: string; answer: string }) => ({
          question: sanitizeHumanProse(String(f.question), false),
          answer: sanitizeHumanProse(String(f.answer), true),
        }));
      if (cleanedFaqs.length > 0) {
        formattedFaqItems = JSON.stringify(cleanedFaqs);
      }
    }

    const blogPayload = {
      title: cleanedTitle,
      slug: uniqueSlug,
      excerpt: cleanedExcerpt,
      content: cleanedContent,
      takeaways: formattedTakeaways,
      tags: JSON.stringify(finalTags),
      ...(formattedFaqItems !== null ? { faqItems: formattedFaqItems } : {}),
      image: finalImage,
      category: cleanedCategory,
      readTime: computedReadTime,
      authorName: String(authorName).trim() || 'GBN Executive Board',
      authorRole: String(authorRole).trim() || 'Global Business Network Leadership',
      published: Boolean(published),
      featured: Boolean(featured),
    };

    const savedBlog =
      typeof blogId === 'string' && blogId.trim()
        ? await prisma.blog.update({
            where: { id: blogId.trim() },
            data: blogPayload,
          })
        : await prisma.blog.create({
            data: blogPayload,
          });

    // Link published blog ID back to the AI chat history message (if published from Chat Studio)
    if (typeof messageId === 'string' && messageId.trim()) {
      const existingMsg = await prisma.aiChatMessage.findUnique({
        where: { id: messageId.trim() },
      });

      if (existingMsg) {
        let updatedBlog: GeneratedBlogDraft | null = null;
        try {
          const prev = existingMsg.generatedBlog
            ? (JSON.parse(existingMsg.generatedBlog) as GeneratedBlogDraft)
            : null;
          updatedBlog = {
            ...(prev || {}),
            title: savedBlog.title,
            slug: savedBlog.slug,
            excerpt: savedBlog.excerpt,
            content: savedBlog.content,
            takeaways: takeawaysList,
            tags: finalTags,
            category: savedBlog.category,
            readTime: savedBlog.readTime,
            authorName: savedBlog.authorName,
            authorRole: savedBlog.authorRole,
            image: savedBlog.image,
          };
        } catch {
          updatedBlog = null;
        }

        await prisma.aiChatMessage.update({
          where: { id: messageId.trim() },
          data: {
            publishedBlogId: savedBlog.id,
            ...(updatedBlog ? { generatedBlog: JSON.stringify(updatedBlog) } : {}),
            ...(savedBlog.image ? { generatedImage: savedBlog.image } : {}),
          },
        });
      }
    }

    return NextResponse.json(
      {
        success: true,
        message: savedBlog.published
          ? 'Blog article published live to the Blog Page!'
          : 'Blog article saved as draft in Blogs CMS!',
        data: savedBlog,
      },
      { status: blogId ? 200 : 201 }
    );
  } catch (error) {
    console.error('Error publishing AI blog:', error);
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error ? error.message : 'Failed to publish blog article',
      },
      { status: 500 }
    );
  }
}
