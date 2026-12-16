import fs from 'fs/promises';
import path from 'path';
import { prisma } from '@/lib/prisma';

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
};

/**
 * Persists an image Buffer to BOTH MariaDB (MediaAsset table, survives Hostinger redeploys)
 * and local public/uploads/ cache, returning the permanent runtime URL `/api/uploads/<filename>`.
 */
export async function persistMediaAsset(
  buffer: Buffer,
  mimeType: string,
  prefix = 'ai-cover'
): Promise<{ url: string; filename: string; savedToDb: boolean; savedToDisk: boolean }> {
  const cleanMime = (mimeType || 'image/png').split(';')[0].trim().toLowerCase();
  const ext = EXT_BY_MIME[cleanMime] || (cleanMime.includes('jpeg') || cleanMime.includes('jpg') ? '.jpg' : cleanMime.includes('webp') ? '.webp' : '.png');

  const uniqueId = `${Date.now()}-${Math.floor(Math.random() * 1000000)}`;
  const filename = `${prefix}-${uniqueId}${ext}`;

  let savedToDb = false;
  let savedToDisk = false;

  // 1. Save to MariaDB MediaAsset so images survive future deployments and serverless environments
  try {
    await prisma.mediaAsset.create({
      data: {
        filename,
        mimeType: cleanMime,
        data: buffer.toString('base64'),
      },
    });
    savedToDb = true;
  } catch (dbErr) {
    console.warn('Could not persist MediaAsset to database:', dbErr);
  }

  // 2. Write local disk cache in public/uploads/ for fast zero-DB serving
  const uploadDir = path.join(process.cwd(), 'public', 'uploads');
  try {
    await fs.mkdir(uploadDir, { recursive: true });
    await fs.writeFile(path.join(uploadDir, filename), buffer);
    savedToDisk = true;
  } catch (fsErr) {
    console.warn('Could not write MediaAsset disk cache:', fsErr);
  }

  if (savedToDb || savedToDisk) {
    return {
      url: `/api/uploads/${filename}`,
      filename,
      savedToDb,
      savedToDisk,
    };
  }

  // Ultimate fallback if neither DB nor disk succeeded
  return {
    url: `data:${cleanMime};base64,${buffer.toString('base64')}`,
    filename,
    savedToDb: false,
    savedToDisk: false,
  };
}
