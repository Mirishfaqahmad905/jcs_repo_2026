import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_COLLEGE,
  DEFAULT_FACULTY,
  DEFAULT_PROGRAMS,
  DEFAULT_ADMISSIONS,
  DEFAULT_ABOUT,
  DEFAULT_CONTACT,
  DEFAULT_NOTIFICATIONS,
  DEFAULT_GALLERY,
  DEFAULT_SETTINGS,
  DEFAULT_CAROUSEL,
  DEFAULT_INQUIRIES
} from '../src/data/defaults.js';
import { DEFAULT_ADMIN } from './defaultAdmin.js';

export type StorageMode = 'blob' | 'fallback';

export interface BlobEnvelope<T> {
  version: 1;
  collection: string;
  updatedAt: string;
  data: T;
}

export interface WriteResult {
  ok: boolean;
  storage: StorageMode;
  error?: string;
}

export interface BlobClientAdapter {
  get: (
    pathname: string,
    options: { access: 'public' | 'private'; useCache?: boolean; token?: string }
  ) => Promise<{ statusCode: number; stream: ReadableStream<Uint8Array> | null } | null>;
  put: (
    pathname: string,
    body: string | Buffer,
    options: {
      access: 'public' | 'private';
      addRandomSuffix?: boolean;
      allowOverwrite?: boolean;
      contentType?: string;
      cacheControlMaxAge?: number;
      token?: string;
    }
  ) => Promise<{ url: string; pathname: string }>;
}

const BLOB_PREFIX = 'jcs-data/';
const CACHE_TTL_MS = 15_000;

interface CacheEntry {
  value: unknown;
  cachedAt: number;
}

const cache = new Map<string, CacheEntry>();
let resolvedBlobAccess: 'public' | 'private' | null = null;
let injectedBlobClient: BlobClientAdapter | null = null;

/**
 * Allows unit tests to inject a mock Blob client without real network calls or secrets.
 */
export function setBlobClientForTests(client: BlobClientAdapter | null): void {
  injectedBlobClient = client;
  resolvedBlobAccess = null;
  cache.clear();
}

export function clearStoreCache(): void {
  cache.clear();
  resolvedBlobAccess = null;
}

export function isServerlessEnv(): boolean {
  return Boolean(
    process.env.VERCEL ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.LAMBDA_TASK_ROOT
  );
}

export function hasBlobToken(): boolean {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  return Boolean(token && token.trim().length > 0);
}

export function getStorageMode(): StorageMode {
  return hasBlobToken() ? 'blob' : 'fallback';
}

export function getBlobPathname(filename: string): string {
  const safeName = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '');
  return `${BLOB_PREFIX}${safeName}`;
}

export function getBlobAccessMode(): 'public' | 'private' {
  if (resolvedBlobAccess) return resolvedBlobAccess;
  const envAccess = process.env.BLOB_ACCESS?.trim().toLowerCase();
  if (envAccess === 'private' || envAccess === 'public') {
    return envAccess;
  }
  return 'public';
}

function getCollectionName(filename: string): string {
  return path.basename(filename, '.json');
}

function cloneValue<T>(value: T): T {
  try {
    return structuredClone(value);
  } catch {
    return JSON.parse(JSON.stringify(value)) as T;
  }
}

export function getBundledDefault<T>(filename: string, fallback: T): T {
  switch (filename) {
    case 'admin.json':
      return cloneValue(DEFAULT_ADMIN) as unknown as T;
    case 'college.json':
      return cloneValue(DEFAULT_COLLEGE) as unknown as T;
    case 'faculty.json':
      return cloneValue(DEFAULT_FACULTY) as unknown as T;
    case 'programs.json':
      return cloneValue(DEFAULT_PROGRAMS) as unknown as T;
    case 'admissions.json':
      return cloneValue(DEFAULT_ADMISSIONS) as unknown as T;
    case 'about.json':
      return cloneValue(DEFAULT_ABOUT) as unknown as T;
    case 'contact.json':
      return cloneValue(DEFAULT_CONTACT) as unknown as T;
    case 'notifications.json':
      return cloneValue(DEFAULT_NOTIFICATIONS) as unknown as T;
    case 'gallery.json':
      return cloneValue(DEFAULT_GALLERY) as unknown as T;
    case 'settings.json':
      return cloneValue(DEFAULT_SETTINGS) as unknown as T;
    case 'carousel.json':
      return cloneValue(DEFAULT_CAROUSEL) as unknown as T;
    case 'inquiries.json':
    case 'contact-messages.json':
    case 'announcements.json':
    case 'announcement-applications.json':
      return cloneValue(DEFAULT_INQUIRIES) as unknown as T;
    case 'facebook-import-meta.json':
    case 'gallery-import-meta.json':
      return {
        importVersion: 0,
        lastAttemptAt: '',
        found: 0,
        imported: 0,
        skipped: 0,
        error: '',
        lastStatus: 'never'
      } as unknown as T;
    default:
      return cloneValue(fallback);
  }
}

function getStandardDir(): string {
  return path.join(process.cwd(), 'server', 'data');
}

function safeResolveLocalFile(baseDir: string, filename: string): string | null {
  const safeName = path.basename(filename);
  const resolvedBase = path.resolve(baseDir);
  const resolvedPath = path.resolve(resolvedBase, safeName);
  if (!resolvedPath.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return resolvedPath;
}

function isEnvelope<T>(parsed: unknown): parsed is BlobEnvelope<T> {
  return (
    Boolean(parsed) &&
    typeof parsed === 'object' &&
    !Array.isArray(parsed) &&
    'version' in (parsed as Record<string, unknown>) &&
    'data' in (parsed as Record<string, unknown>)
  );
}

function unwrapEnvelope<T>(parsed: unknown): T {
  if (isEnvelope<T>(parsed)) {
    return parsed.data;
  }
  return parsed as T;
}

function buildEnvelope<T>(filename: string, data: T): BlobEnvelope<T> {
  return {
    version: 1,
    collection: getCollectionName(filename),
    updatedAt: new Date().toISOString(),
    data
  };
}

function sanitizeBlobError(err: unknown, activeToken?: string): string {
  const parts: string[] = [];
  if (err && typeof err === 'object') {
    const e = err as { name?: unknown; message?: unknown; statusCode?: unknown; status?: unknown; code?: unknown; cause?: unknown };
    const name = typeof e.name === 'string' && e.name && e.name !== 'Error' ? e.name : '';
    const msg = typeof e.message === 'string' ? e.message.trim() : '';
    const status = e.statusCode ?? e.status;
    if (name && msg && !msg.startsWith(name)) {
      parts.push(`${name}: ${msg}`);
    } else if (msg) {
      parts.push(msg);
    } else if (name) {
      parts.push(name);
    }
    if (status) {
      parts.push(`status ${status}`);
    }
    if (e.cause && typeof e.cause === 'object') {
      const causeMsg = (e.cause as { message?: unknown }).message;
      if (typeof causeMsg === 'string' && causeMsg.trim() && !msg.includes(causeMsg.trim())) {
        parts.push(causeMsg.trim());
      }
    }
  } else if (typeof err === 'string' && err.trim()) {
    parts.push(err.trim());
  }

  let combined = parts.filter(Boolean).join(' | ') || 'Unknown Blob storage error.';
  if (activeToken && activeToken.trim()) {
    combined = combined.split(activeToken.trim()).join('[REDACTED]');
  }
  combined = combined
    .replace(/vercel_blob_[a-z0-9_]+/gi, '[REDACTED_TOKEN]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/\btoken=[A-Za-z0-9._-]+/gi, 'token=[REDACTED]');

  return combined.length > 260 ? `${combined.slice(0, 257)}...` : combined;
}

function isNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; message?: string; statusCode?: number; status?: number };
  return (
    e.name === 'BlobNotFoundError' ||
    e.statusCode === 404 ||
    e.status === 404 ||
    /not\s*found/i.test(e.message || '')
  );
}

function isAccessMismatchError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; message?: string; statusCode?: number; status?: number };
  const msg = e.message || '';
  return (
    e.name === 'BlobAccessError' ||
    e.statusCode === 403 ||
    e.status === 403 ||
    /private.*public|public.*private|cannot use.*(?:public|private)|access/i.test(msg)
  );
}

async function getBlobClient(): Promise<BlobClientAdapter> {
  if (injectedBlobClient) return injectedBlobClient;
  const sdk = await import('@vercel/blob');
  return {
    get: async (pathname, options) => {
      const res = await sdk.get(pathname, options);
      if (!res) return null;
      return {
        statusCode: res.statusCode,
        stream: res.statusCode === 200 ? res.stream : null
      };
    },
    put: async (pathname, body, options) => {
      const res = await sdk.put(pathname, body, options);
      return { url: res.url, pathname: res.pathname };
    }
  };
}

async function readStreamText(stream: ReadableStream<Uint8Array>): Promise<string> {
  const response = new Response(stream);
  return await response.text();
}

async function blobGetWithAccessFallback(
  client: BlobClientAdapter,
  pathname: string,
  token: string
): Promise<{ exists: boolean; text: string | null; access: 'public' | 'private' }> {
  const primary = getBlobAccessMode();
  const alternate: 'public' | 'private' = primary === 'public' ? 'private' : 'public';

  for (const access of [primary, alternate]) {
    try {
      const res = await client.get(pathname, { access, useCache: false, token });
      resolvedBlobAccess = access;
      if (!res) {
        return { exists: false, text: null, access };
      }
      if (res.statusCode === 200 && res.stream) {
        const text = await readStreamText(res.stream);
        return { exists: true, text, access };
      }
      return { exists: false, text: null, access };
    } catch (err) {
      if (isNotFoundError(err)) {
        resolvedBlobAccess = access;
        return { exists: false, text: null, access };
      }
      if (access === primary && isAccessMismatchError(err)) {
        continue;
      }
      throw err;
    }
  }
  return { exists: false, text: null, access: primary };
}

async function blobPutWithAccessFallback(
  client: BlobClientAdapter,
  pathname: string,
  body: string,
  token: string
): Promise<{ url: string; pathname: string; access: 'public' | 'private' }> {
  const primary = getBlobAccessMode();
  const alternate: 'public' | 'private' = primary === 'public' ? 'private' : 'public';

  for (const access of [primary, alternate]) {
    try {
      const res = await client.put(pathname, body, {
        access,
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: 'application/json',
        token
      });
      resolvedBlobAccess = access;
      return { ...res, access };
    } catch (err) {
      if (access === primary && isAccessMismatchError(err)) {
        continue;
      }
      throw err;
    }
  }
  throw new Error('Failed to write blob with available access modes.');
}

function getFreshCache<T>(filename: string): T | null {
  const entry = cache.get(filename);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt < CACHE_TTL_MS) {
    return cloneValue(entry.value as T);
  }
  return null;
}

function getStaleCache<T>(filename: string): T | null {
  const entry = cache.get(filename);
  return entry ? cloneValue(entry.value as T) : null;
}

function setCache<T>(filename: string, value: T): void {
  cache.set(filename, { value: cloneValue(value), cachedAt: Date.now() });
}

/**
 * Durable async reader:
 * - When BLOB_READ_WRITE_TOKEN is set: read-through cache (15s TTL) -> Vercel Blob.
 *   Seeds default ONLY when blob does not exist yet (404 / null). Never overwrites existing blobs.
 *   Never crashes on Blob outages (falls back to stale cache -> bundled default).
 * - When token is absent: uses local JSON files (outside serverless) or in-memory/bundled defaults.
 */
export async function readCollection<T>(filename: string, defaultValue: T): Promise<T> {
  if (hasBlobToken() && filename !== 'admin.json') {
    const fresh = getFreshCache<T>(filename);
    if (fresh !== null) return fresh;

    const token = process.env.BLOB_READ_WRITE_TOKEN!.trim();
    const pathname = getBlobPathname(filename);

    try {
      const client = await getBlobClient();
      const result = await blobGetWithAccessFallback(client, pathname, token);

      if (result.exists && result.text) {
        const parsed = JSON.parse(result.text);
        const unwrapped = unwrapEnvelope<T>(parsed);
        if (unwrapped !== null && unwrapped !== undefined) {
          setCache(filename, unwrapped);
          return cloneValue(unwrapped);
        }
      }

      // Blob does not exist yet: lazily seed once from bundled default.
      const seedData = getBundledDefault<T>(filename, defaultValue);
      try {
        await blobPutWithAccessFallback(
          client,
          pathname,
          JSON.stringify(buildEnvelope(filename, seedData), null, 2),
          token
        );
      } catch {
        // Non-fatal seed failure; still return bundled default cleanly.
      }
      setCache(filename, seedData);
      return cloneValue(seedData);
    } catch (err) {
      console.error(
        `[Blob Store] Read failed for ${pathname}:`,
        err instanceof Error ? err.message : 'Unknown error'
      );
      const stale = getStaleCache<T>(filename);
      if (stale !== null) return stale;
      return getBundledDefault<T>(filename, defaultValue);
    }
  }

  return readJsonFile<T>(filename, defaultValue);
}

/**
 * Durable async writer:
 * - When BLOB_READ_WRITE_TOKEN is set: writes versioned JSON envelope to Vercel Blob
 *   with addRandomSuffix: false, allowOverwrite: true, then updates cache.
 *   Never throws unhandled errors.
 * - admin.json is NEVER written to a public blob.
 * - When token is absent: writes to local JSON (non-serverless) or in-memory cache.
 */
export async function writeCollection<T>(filename: string, data: T): Promise<WriteResult> {
  if (hasBlobToken() && filename !== 'admin.json') {
    const token = process.env.BLOB_READ_WRITE_TOKEN!.trim();
    const pathname = getBlobPathname(filename);

    try {
      const client = await getBlobClient();
      const serialized = JSON.stringify(buildEnvelope(filename, data), null, 2);
      await blobPutWithAccessFallback(client, pathname, serialized, token);
      setCache(filename, data);
      return { ok: true, storage: 'blob' };
    } catch (err) {
      console.error(
        `[Blob Store] Write failed for ${pathname}:`,
        err instanceof Error ? err.message : 'Unknown error'
      );
      return {
        ok: false,
        storage: 'blob',
        error: 'Unable to save changes to persistent storage right now. Please try again.'
      };
    }
  }

  if (filename === 'admin.json' && isServerlessEnv()) {
    setCache(filename, data);
    return {
      ok: false,
      storage: getStorageMode(),
      error: 'On Vercel, update ADMIN_PASSWORD in Project Settings → Environment Variables.'
    };
  }

  const ok = writeJsonFile(filename, data);
  return { ok, storage: 'fallback', ...(ok ? {} : { error: 'Failed to save data.' }) };
}

/**
 * Synchronous fallback reader (used for local dev, admin.json fallback, and non-Blob environments).
 */
export function readJsonFile<T>(filename: string, defaultValue: T): T {
  const cached = getStaleCache<T>(filename);

  if (isServerlessEnv()) {
    if (cached !== null) return cached;

    const localFile = safeResolveLocalFile(getStandardDir(), filename);
    if (localFile) {
      try {
        if (fs.existsSync(localFile)) {
          const parsed = JSON.parse(fs.readFileSync(localFile, 'utf-8'));
          const unwrapped = unwrapEnvelope<T>(parsed);
          if (unwrapped !== null && unwrapped !== undefined) {
            setCache(filename, unwrapped);
            return cloneValue(unwrapped);
          }
        }
      } catch {
        // Fall through to bundled TS defaults
      }
    }

    const bundled = getBundledDefault<T>(filename, defaultValue);
    setCache(filename, bundled);
    return cloneValue(bundled);
  }

  const dataDir = getStandardDir();
  const filePath = safeResolveLocalFile(dataDir, filename);
  if (!filePath) {
    return getBundledDefault<T>(filename, defaultValue);
  }

  try {
    if (!fs.existsSync(filePath)) {
      if (cached !== null) return cached;
      const initial = getBundledDefault<T>(filename, defaultValue);
      writeJsonFile(filename, initial);
      return cloneValue(initial);
    }
    const content = fs.readFileSync(filePath, 'utf-8');
    const unwrapped = unwrapEnvelope<T>(JSON.parse(content));
    setCache(filename, unwrapped);
    return cloneValue(unwrapped);
  } catch (error) {
    console.error(`[JSON Store] Error reading ${filename}:`, error);

    const backupPath = safeResolveLocalFile(path.join(dataDir, 'backups'), `${filename}.bak`);
    if (backupPath && fs.existsSync(backupPath)) {
      try {
        const restored = unwrapEnvelope<T>(JSON.parse(fs.readFileSync(backupPath, 'utf-8')));
        setCache(filename, restored);
        return cloneValue(restored);
      } catch {
        // ignore backup error
      }
    }

    if (cached !== null) return cached;
    return getBundledDefault<T>(filename, defaultValue);
  }
}

/**
 * Synchronous atomic fallback writer (writes disk only outside serverless).
 */
export function writeJsonFile<T>(filename: string, data: T): boolean {
  setCache(filename, data);

  if (isServerlessEnv()) {
    return true;
  }

  const targetDir = getStandardDir();
  const backupDir = path.join(targetDir, 'backups');
  const filePath = safeResolveLocalFile(targetDir, filename);
  if (!filePath) return false;

  const tempPath = path.join(
    targetDir,
    `${path.basename(filename)}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}.tmp`
  );
  const backupPath = safeResolveLocalFile(backupDir, `${filename}.bak`);

  try {
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }
    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true });
    }

    fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf-8');

    if (backupPath && fs.existsSync(filePath)) {
      try {
        fs.copyFileSync(filePath, backupPath);
      } catch {
        // non-fatal
      }
    }

    fs.renameSync(tempPath, filePath);
    return true;
  } catch (error) {
    console.error(`[JSON Store] Error writing ${filename}:`, error);
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch {
      // ignore
    }
    return false;
  }
}

/**
 * Initialize local JSON seed files ONLY outside serverless/Blob environments.
 * Never overwrites existing Blob or disk data on startup.
 */
export async function initializeSeedData(): Promise<void> {
  if (isServerlessEnv() || hasBlobToken()) {
    return;
  }

  const dataDir = getStandardDir();
  try {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
  } catch {
    return;
  }

  const adminFile = safeResolveLocalFile(dataDir, 'admin.json');
  if (adminFile && !fs.existsSync(adminFile)) {
    writeJsonFile('admin.json', DEFAULT_ADMIN);
  } else {
    const currentAdmin = readJsonFile('admin.json', DEFAULT_ADMIN);
    if (currentAdmin.username === 'jamal' || currentAdmin.username === 'jcsmayar') {
      writeJsonFile('admin.json', { ...currentAdmin, username: 'admin' });
    }
  }

  readJsonFile('college.json', DEFAULT_COLLEGE);
  readJsonFile('faculty.json', DEFAULT_FACULTY);
  readJsonFile('programs.json', DEFAULT_PROGRAMS);
  readJsonFile('admissions.json', DEFAULT_ADMISSIONS);
  readJsonFile('about.json', DEFAULT_ABOUT);
  readJsonFile('contact.json', DEFAULT_CONTACT);
  readJsonFile('notifications.json', DEFAULT_NOTIFICATIONS);
  readJsonFile('gallery.json', DEFAULT_GALLERY);
  readJsonFile('settings.json', DEFAULT_SETTINGS);
  readJsonFile('carousel.json', DEFAULT_CAROUSEL);
  readJsonFile('inquiries.json', DEFAULT_INQUIRIES);
  readJsonFile('contact-messages.json', DEFAULT_INQUIRIES);
  readJsonFile('announcements.json', []);
  readJsonFile('announcement-applications.json', []);
}

export interface ImageUploadResult {
  ok: boolean;
  url?: string;
  pathname?: string;
  access?: 'public' | 'private';
  status?: number;
  error?: string;
}

const IMAGE_CACHE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
const ALLOWED_UPLOAD_FOLDERS = new Set(['announcements', 'applications', 'gallery']);

function normalizeImageMime(contentType: string): string {
  const clean = (contentType || '').split(';')[0].trim().toLowerCase();
  if (clean === 'image/jpg') return 'image/jpeg';
  if (/^image\/(?:jpeg|png|webp|gif)$/.test(clean)) return clean;
  return 'image/jpeg';
}

/**
 * Upload a validated image Buffer to Vercel Blob under jcs-uploads/<folder>/...
 * Automatically tries configured BLOB_ACCESS (public/private) and falls back to the opposite access mode on mismatch.
 * Surfaces sanitized underlying @vercel/blob errors instead of generic messages.
 */
export async function uploadImageToBlob(
  folder: 'announcements' | 'applications' | 'gallery',
  safeFilename: string,
  buffer: Buffer,
  contentType: string,
  options?: { fixedPathname?: string; allowOverwrite?: boolean }
): Promise<ImageUploadResult> {
  if (!hasBlobToken()) {
    return {
      ok: false,
      status: 503,
      error: 'Image upload requires Vercel Blob storage (BLOB_READ_WRITE_TOKEN). You can paste an image URL instead.'
    };
  }

  const token = process.env.BLOB_READ_WRITE_TOKEN!.trim();
  const bodyBuffer = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  if (bodyBuffer.length === 0) {
    return { ok: false, status: 400, error: 'Image buffer is empty.' };
  }

  const baseTarget = options?.fixedPathname
    ? path.basename(options.fixedPathname).replace(/[^a-zA-Z0-9._-]/g, '-')
    : `${Date.now()}-${path.basename(safeFilename).replace(/[^a-zA-Z0-9._-]/g, '-')}`;
  const cleanTarget = baseTarget.replace(/^-+/, '') || `image-${Date.now()}.jpg`;
  const pathname = `jcs-uploads/${folder}/${cleanTarget}`;
  const normalizedContentType = normalizeImageMime(contentType);
  const allowOverwrite = options?.allowOverwrite ?? true;

  const primary = getBlobAccessMode();
  const alternate: 'public' | 'private' = primary === 'public' ? 'private' : 'public';

  try {
    const client = await getBlobClient();
    let lastErr: unknown;

    for (const access of [primary, alternate]) {
      try {
        const res = await client.put(pathname, bodyBuffer, {
          access,
          addRandomSuffix: false,
          allowOverwrite,
          contentType: normalizedContentType,
          cacheControlMaxAge: IMAGE_CACHE_MAX_AGE_SECONDS,
          token
        });
        resolvedBlobAccess = access;
        const publicUrl =
          access === 'private' || /\.private\.blob\.vercel-storage\.com/i.test(res.url)
            ? `/api/media/blob/${folder}/${encodeURIComponent(cleanTarget)}`
            : res.url;
        return { ok: true, url: publicUrl, pathname: res.pathname, access };
      } catch (err) {
        lastErr = err;
        const detail = sanitizeBlobError(err, token);
        if (access === primary && isAccessMismatchError(err)) {
          console.warn(
            `[Blob Upload] Access "${primary}" rejected for ${pathname} (${detail}); retrying "${alternate}".`
          );
          continue;
        }
        console.error(
          `[Blob Upload] Failed for ${pathname} (access=${access}, bytes=${bodyBuffer.length}, contentType=${normalizedContentType}): ${detail}`
        );
        return {
          ok: false,
          status: 503,
          error: detail
        };
      }
    }

    const finalDetail = sanitizeBlobError(lastErr, token);
    console.error(
      `[Blob Upload] Failed after access retries for ${pathname} (bytes=${bodyBuffer.length}, contentType=${normalizedContentType}): ${finalDetail}`
    );
    return {
      ok: false,
      status: 503,
      error: finalDetail
    };
  } catch (err) {
    const detail = sanitizeBlobError(err, token);
    console.error(
      `[Blob Upload] Unexpected failure for ${pathname} (bytes=${bodyBuffer.length}, contentType=${normalizedContentType}): ${detail}`
    );
    return {
      ok: false,
      status: 503,
      error: detail
    };
  }
}

/**
 * Safely reads an uploaded image blob under jcs-uploads/<folder>/<filename>
 * for stores configured with private access. Never accesses jcs-data/.
 */
export async function readUploadedBlob(
  folder: string,
  filename: string
): Promise<{ ok: true; stream: ReadableStream<Uint8Array>; contentType: string } | { ok: false; status: number }> {
  if (!hasBlobToken()) {
    return { ok: false, status: 404 };
  }
  if (!ALLOWED_UPLOAD_FOLDERS.has(folder)) {
    return { ok: false, status: 400 };
  }
  const safeName = path.basename(filename);
  if (
    safeName !== filename ||
    !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,160}\.(?:jpe?g|png|webp|gif)$/i.test(safeName)
  ) {
    return { ok: false, status: 400 };
  }

  const ext = path.extname(safeName).toLowerCase();
  const contentType =
    ext === '.png'
      ? 'image/png'
      : ext === '.webp'
        ? 'image/webp'
        : ext === '.gif'
          ? 'image/gif'
          : 'image/jpeg';

  const token = process.env.BLOB_READ_WRITE_TOKEN!.trim();
  const pathname = `jcs-uploads/${folder}/${safeName}`;
  const primary = getBlobAccessMode();
  const alternate: 'public' | 'private' = primary === 'public' ? 'private' : 'public';

  try {
    const client = await getBlobClient();
    for (const access of [primary, alternate]) {
      try {
        const res = await client.get(pathname, { access, useCache: true, token });
        resolvedBlobAccess = access;
        if (res && res.statusCode === 200 && res.stream) {
          return { ok: true, stream: res.stream, contentType };
        }
        return { ok: false, status: 404 };
      } catch (err) {
        if (isNotFoundError(err)) {
          return { ok: false, status: 404 };
        }
        if (access === primary && isAccessMismatchError(err)) {
          continue;
        }
        return { ok: false, status: 502 };
      }
    }
    return { ok: false, status: 404 };
  } catch {
    return { ok: false, status: 502 };
  }
}
