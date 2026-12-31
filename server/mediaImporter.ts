import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import {
  hasBlobToken,
  readCollection,
  writeCollection,
  uploadImageToBlob
} from './dataStore.js';
import { cleanString } from './validation.js';
import { DEFAULT_GALLERY, DEFAULT_CAROUSEL } from '../src/data/defaults.js';
import type { GalleryItem, CarouselSlide } from '../src/types.js';

export const FACEBOOK_PAGE_URL = 'https://www.facebook.com/JCSmayar/photos';
export const FACEBOOK_SOURCE = 'facebook.com/JCSmayar';
export const FACEBOOK_DEFAULT_CAPTION =
  'Jamal College of Sciences, Mayar — from our Facebook page';
export const MAX_FACEBOOK_PHOTOS = 60;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MIN_FACEBOOK_IMAGE_BYTES = 15 * 1024;
const AUTO_IMPORT_COOLDOWN_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 12_000;
const MAX_REDIRECTS = 5;

const BROWSER_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  Accept:
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  'Cache-Control': 'no-cache'
};

const IMAGE_HEADERS: Record<string, string> = {
  'User-Agent': BROWSER_HEADERS['User-Agent'],
  Accept: 'image/avif,image/webp,image/jpeg,image/png,image/*,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9'
};

export interface ImportMeta {
  lastAttemptAt: string;
  lastStatus: 'never' | 'ok' | 'blocked' | 'error' | 'skipped';
  importedCount: number;
  skippedCount: number;
  lastMessage?: string;
}

export interface FacebookImportResult {
  ok: boolean;
  blocked: boolean;
  imported: number;
  skipped: number;
  discovered: number;
  total: number;
  errors: string[];
  message: string;
}

export interface FacebookPhotoCandidate {
  url: string;
  photoId: string;
  score: number;
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
type DnsLookupLike = (
  hostname: string
) => Promise<Array<{ address: string; family: number }>>;

interface MediaImporterDeps {
  fetchImpl?: FetchLike;
  dnsLookupImpl?: DnsLookupLike;
  minFacebookBytes?: number;
}

let testDeps: MediaImporterDeps | null = null;
let inFlightAutoImport: Promise<FacebookImportResult | null> | null = null;
let lastAutoAttemptMemoryMs = 0;

export function setMediaImporterDepsForTests(deps: MediaImporterDeps | null): void {
  testDeps = deps;
  inFlightAutoImport = null;
  lastAutoAttemptMemoryMs = 0;
}

export function resetAutoImportState(): void {
  inFlightAutoImport = null;
  lastAutoAttemptMemoryMs = 0;
}

function getFetch(): FetchLike {
  return testDeps?.fetchImpl ?? globalThis.fetch;
}

function getDnsLookup(): DnsLookupLike {
  if (testDeps?.dnsLookupImpl) return testDeps.dnsLookupImpl;
  return (hostname: string) => dns.lookup(hostname, { all: true, verbatim: true });
}

function getMinFacebookBytes(): number {
  return typeof testDeps?.minFacebookBytes === 'number'
    ? testDeps.minFacebookBytes
    : MIN_FACEBOOK_IMAGE_BYTES;
}

/* ==========================================================================
   SSRF PROTECTION HELPERS
   ========================================================================== */

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    value = ((value << 8) | n) >>> 0;
  }
  return value;
}

function inIpv4Cidr(ipInt: number, baseIp: string, prefixLen: number): boolean {
  const baseInt = ipv4ToInt(baseIp);
  if (baseInt === null) return false;
  const mask = prefixLen === 0 ? 0 : (0xffffffff << (32 - prefixLen)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const version = net.isIP(ip);
  if (version === 0) return true;

  if (version === 4) {
    const ipInt = ipv4ToInt(ip);
    if (ipInt === null) return true;
    return (
      inIpv4Cidr(ipInt, '0.0.0.0', 8) ||
      inIpv4Cidr(ipInt, '10.0.0.0', 8) ||
      inIpv4Cidr(ipInt, '100.64.0.0', 10) ||
      inIpv4Cidr(ipInt, '127.0.0.0', 8) ||
      inIpv4Cidr(ipInt, '169.254.0.0', 16) ||
      inIpv4Cidr(ipInt, '172.16.0.0', 12) ||
      inIpv4Cidr(ipInt, '192.0.0.0', 24) ||
      inIpv4Cidr(ipInt, '192.0.2.0', 24) ||
      inIpv4Cidr(ipInt, '192.168.0.0', 16) ||
      inIpv4Cidr(ipInt, '198.18.0.0', 15) ||
      inIpv4Cidr(ipInt, '198.51.100.0', 24) ||
      inIpv4Cidr(ipInt, '203.0.113.0', 24) ||
      inIpv4Cidr(ipInt, '224.0.0.0', 4) ||
      inIpv4Cidr(ipInt, '240.0.0.0', 4)
    );
  }

  // IPv6 checks
  const zoneIdx = ip.indexOf('%');
  const cleanIp = zoneIdx >= 0 ? ip.slice(0, zoneIdx) : ip;

  if (cleanIp === '::' || cleanIp === '::1') return true;
  if (cleanIp.startsWith('::ffff:')) {
    const mapped = cleanIp.slice('::ffff:'.length);
    if (net.isIP(mapped) === 4) {
      return isPrivateOrReservedIp(mapped);
    }
    const hexParts = mapped.split(':');
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (Number.isFinite(hi) && Number.isFinite(lo)) {
        const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isPrivateOrReservedIp(ipv4);
      }
    }
    return true;
  }

  // fc00::/7 (ULA), fe80::/10 (link-local), ff00::/8 (multicast), 2001:db8::/32 (docs)
  if (/^f[cd][0-9a-f]{2}:/.test(cleanIp) || cleanIp.startsWith('fc') || cleanIp.startsWith('fd')) {
    return true;
  }
  if (/^fe[89ab][0-9a-f]:/.test(cleanIp)) {
    return true;
  }
  if (cleanIp.startsWith('ff')) {
    return true;
  }
  if (cleanIp.startsWith('2001:db8:') || cleanIp.startsWith('2001:0db8:')) {
    return true;
  }

  return false;
}

function isDisallowedHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/\.$/, '');
  if (!lower) return true;
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower.endsWith('.home.arpa') ||
    lower === 'metadata.google.internal'
  ) {
    return true;
  }
  return false;
}

export function isAllowedFacebookPageUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'facebook.com' ||
      host === 'www.facebook.com' ||
      host === 'm.facebook.com' ||
      host === 'mbasic.facebook.com'
    );
  } catch {
    return false;
  }
}

export function isAllowedFbcdnImageUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (host === 'static.xx.fbcdn.net') return false;
    return host.endsWith('.fbcdn.net');
  } catch {
    return false;
  }
}

export async function assertSafePublicUrl(urlStr: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch {
    throw new Error('Please provide a valid HTTP or HTTPS image URL.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS image URLs are allowed.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed.');
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (isDisallowedHostname(hostname)) {
    throw new Error('This hostname is not allowed for image import.');
  }

  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error('Private or internal IP addresses are not allowed.');
    }
    return parsed;
  }

  const lookup = getDnsLookup();
  let records: Array<{ address: string; family: number }>;
  try {
    records = await lookup(hostname);
  } catch {
    throw new Error('Could not resolve the image host domain.');
  }

  if (!Array.isArray(records) || records.length === 0) {
    throw new Error('Could not resolve the image host domain.');
  }

  for (const record of records) {
    if (!record.address || isPrivateOrReservedIp(record.address)) {
      throw new Error('Image URL resolves to a private or reserved network address.');
    }
  }

  return parsed;
}

async function safeFetchWithRedirects(
  initialUrl: string,
  options: {
    headers: Record<string, string>;
    timeoutMs: number;
    validateUrl: (url: string) => Promise<void>;
  }
): Promise<{ response: Response; finalUrl: string }> {
  const fetchImpl = getFetch();
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await options.validateUrl(currentUrl);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs);

    let res: Response;
    try {
      res = await fetchImpl(currentUrl, {
        method: 'GET',
        headers: options.headers,
        redirect: 'manual',
        signal: controller.signal
      });
    } finally {
      clearTimeout(timer);
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        return { response: res, finalUrl: currentUrl };
      }
      if (hop === MAX_REDIRECTS) {
        throw new Error('Too many redirects while fetching URL.');
      }
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }

    return { response: res, finalUrl: currentUrl };
  }

  throw new Error('Too many redirects while fetching URL.');
}

/* ==========================================================================
   IMAGE VALIDATION & DOWNLOAD
   ========================================================================== */

export function detectImageFormat(
  buffer: Buffer,
  options?: { allowGif?: boolean }
): { ext: string; mime: string } | null {
  if (!buffer || buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }

  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }

  // GIF: GIF87a or GIF89a
  if (options?.allowGif) {
    const header = buffer.subarray(0, 6).toString('ascii');
    if (header === 'GIF87a' || header === 'GIF89a') {
      return { ext: 'gif', mime: 'image/gif' };
    }
  }

  return null;
}

async function readResponseWithCap(res: Response, maxBytes: number): Promise<Buffer> {
  const declared = Number(res.headers.get('content-length') || '0');
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error('Image exceeds the maximum allowed size of 8 MB.');
  }

  if (!res.body) {
    const ab = await res.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      throw new Error('Image exceeds the maximum allowed size of 8 MB.');
    }
    return Buffer.from(ab);
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new Error('Image exceeds the maximum allowed size of 8 MB.');
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks.map((c) => Buffer.from(c)));
}

export async function downloadAndValidateImage(
  url: string,
  options: {
    maxBytes?: number;
    timeoutMs?: number;
    minBytes?: number;
    allowGif?: boolean;
    validateUrl: (u: string) => Promise<void>;
  }
): Promise<{ buffer: Buffer; mime: string; ext: string; finalUrl: string }> {
  const maxBytes = options.maxBytes ?? MAX_IMAGE_BYTES;
  const timeoutMs = options.timeoutMs ?? FETCH_TIMEOUT_MS;

  const { response, finalUrl } = await safeFetchWithRedirects(url, {
    headers: IMAGE_HEADERS,
    timeoutMs,
    validateUrl: options.validateUrl
  });

  if (!response.ok) {
    throw new Error(`Image server returned status ${response.status}.`);
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (!contentType.startsWith('image/')) {
    throw new Error('The URL did not return an image file.');
  }

  const buffer = await readResponseWithCap(response, maxBytes);
  if (options.minBytes && buffer.length < options.minBytes) {
    throw new Error('Image is too small and appears to be a thumbnail or icon.');
  }

  const format = detectImageFormat(buffer, { allowGif: options.allowGif ?? true });
  if (!format) {
    throw new Error('Unsupported or invalid image file content (only JPG, PNG, WEBP, GIF allowed).');
  }

  return { buffer, mime: format.mime, ext: format.ext, finalUrl };
}

/* ==========================================================================
   FACEBOOK HTML PARSING & DEDUPLICATION
   ========================================================================== */

function decodeHtmlAndJsonEscapes(input: string): string {
  return input
    .replace(/\\u0025/gi, '%')
    .replace(/\\u0026/gi, '&')
    .replace(/\\u002f/gi, '/')
    .replace(/\\u003d/gi, '=')
    .replace(/\\u003f/gi, '?')
    .replace(/\\u003a/gi, ':')
    .replace(/\\\//g, '/')
    .replace(/&amp;/gi, '&')
    .replace(/&#x2f;/gi, '/')
    .replace(/&#47;/g, '/');
}

function isLikelyTinyOrChromeImage(urlStr: string): boolean {
  const lower = urlStr.toLowerCase();
  if (lower.includes('static.xx.fbcdn.net')) return true;
  if (lower.includes('t1.30497-1')) return true; // default silhouette avatar
  if (lower.includes('rsrc.php')) return true;
  if (lower.includes('emoji.php')) return true;
  if (lower.includes('/cp0/') && /_(?:s|p)(?:50|60|64|75|80|100|120|130|160)x/.test(lower)) {
    return true;
  }

  // Detect small resize directives like p50x50, s160x160, s200x200, dst-jpg_p100
  const dimMatch = lower.match(/(?:^|[/_.-])([sp])(\d{2,4})x(\d{2,4})(?:[/_.-]|$)/);
  if (dimMatch) {
    const w = Number(dimMatch[2]);
    const h = Number(dimMatch[3]);
    if (Number.isFinite(w) && Number.isFinite(h) && Math.max(w, h) <= 240) {
      return true;
    }
  }

  if (/dst-jpg_[sp](?:50|60|64|75|80|100|110|120|130|160|200)(?:[^0-9]|$)/.test(lower)) {
    return true;
  }

  return false;
}

function extractPhotoIdFromUrl(urlStr: string): string {
  try {
    const parsed = new URL(urlStr);
    const filename = path.basename(parsed.pathname);
    // Standard Facebook photo naming: <prefix>_<photoId>_<suffix>_[no].jpg
    const fbMatch = filename.match(/(\d{6,24})_(\d{6,24})_(\d{6,24})_[no]/i);
    if (fbMatch) {
      return fbMatch[2];
    }
    const altMatch = filename.match(/(\d{10,24})/);
    if (altMatch) {
      return altMatch[1];
    }
    return crypto.createHash('sha1').update(parsed.pathname).digest('hex').slice(0, 16);
  } catch {
    return crypto.createHash('sha1').update(urlStr).digest('hex').slice(0, 16);
  }
}

function scoreCandidateUrl(urlStr: string): number {
  const lower = urlStr.toLowerCase();
  let score = 0;

  if (lower.includes('t39.30808')) score += 1000;
  if (!lower.includes('stp=')) score += 300; // un-cropped / full-size version

  const dimMatch = lower.match(/(?:^|[/_.-])([sp])(\d{2,4})x(\d{2,4})(?:[/_.-]|$)/);
  if (dimMatch) {
    const w = Number(dimMatch[2]);
    const h = Number(dimMatch[3]);
    if (Number.isFinite(w) && Number.isFinite(h)) {
      score += Math.min(w * h, 4_000_000) / 10_000;
    }
  } else {
    score += 200;
  }

  if (lower.includes('nc_cat=')) score += 10;
  return score;
}

export function extractFacebookPhotoCandidates(rawHtml: string): FacebookPhotoCandidate[] {
  if (!rawHtml || typeof rawHtml !== 'string') return [];

  const decoded = decodeHtmlAndJsonEscapes(rawHtml);
  const urlRegex = /https:\/\/scontent[a-z0-9.-]*\.fbcdn\.net\/[^\s"'<>\\)]+/gi;
  const matches = decoded.match(urlRegex) || [];

  const order: string[] = [];
  const bestById = new Map<string, FacebookPhotoCandidate>();

  for (const raw of matches) {
    const cleaned = raw.replace(/[",;.)\]}>]+$/g, '');
    if (!isAllowedFbcdnImageUrl(cleaned)) continue;
    if (isLikelyTinyOrChromeImage(cleaned)) continue;

    // Require a photo-like extension or fbcdn path token
    if (!/\.(?:jpe?g|png|webp)(?:$|\?)/i.test(cleaned)) continue;

    const photoId = extractPhotoIdFromUrl(cleaned);
    const score = scoreCandidateUrl(cleaned);
    const existing = bestById.get(photoId);

    if (!existing) {
      order.push(photoId);
      bestById.set(photoId, { url: cleaned, photoId, score });
    } else if (score > existing.score) {
      bestById.set(photoId, { url: cleaned, photoId, score });
    }
  }

  const all = order
    .map((id) => bestById.get(id)!)
    .filter(Boolean);

  // Prefer t39.30808 photos when present; otherwise keep remaining valid scontent photos
  const t39Only = all.filter((c) => c.url.includes('t39.30808'));
  return t39Only.length > 0 ? t39Only : all;
}

/* ==========================================================================
   HELPERS FOR ORDER & SAFE PERSISTENCE
   ========================================================================== */

function getNextOrder(items: Array<{ order?: number }>): number {
  let max = 0;
  for (const item of items) {
    if (typeof item.order === 'number' && Number.isFinite(item.order) && item.order > max) {
      max = item.order;
    }
  }
  return max + 1;
}

async function saveImportMeta(meta: ImportMeta): Promise<void> {
  lastAutoAttemptMemoryMs = Date.now();
  await writeCollection<ImportMeta>('gallery-import-meta.json', meta).catch(() => {});
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
}

/* ==========================================================================
   PUBLIC IMPORT OPERATIONS
   ========================================================================== */

export async function importPhotosFromFacebook(options?: {
  force?: boolean;
  maxPhotos?: number;
}): Promise<FacebookImportResult> {
  const maxPhotos = Math.min(Math.max(options?.maxPhotos ?? MAX_FACEBOOK_PHOTOS, 1), MAX_FACEBOOK_PHOTOS);

  const existingGallery = await readCollection<GalleryItem[]>('gallery.json', DEFAULT_GALLERY);
  const galleryList = Array.isArray(existingGallery) ? [...existingGallery] : [];

  if (!hasBlobToken()) {
    return {
      ok: false,
      blocked: false,
      imported: 0,
      skipped: 0,
      discovered: 0,
      total: galleryList.length,
      errors: [],
      message:
        'Facebook import requires Vercel Blob storage (BLOB_READ_WRITE_TOKEN). On local dev you can add photos by URL.'
    };
  }

  let html = '';
  try {
    const { response } = await safeFetchWithRedirects(FACEBOOK_PAGE_URL, {
      headers: BROWSER_HEADERS,
      timeoutMs: FETCH_TIMEOUT_MS,
      validateUrl: async (u) => {
        if (!isAllowedFacebookPageUrl(u)) {
          throw new Error('Blocked redirect outside facebook.com.');
        }
      }
    });

    if (!response.ok) {
      const msg = `Facebook returned HTTP ${response.status}. You can still upload photos or paste image URLs from the Admin Gallery tab.`;
      await saveImportMeta({
        lastAttemptAt: new Date().toISOString(),
        lastStatus: 'blocked',
        importedCount: 0,
        skippedCount: 0,
        lastMessage: msg
      });
      return {
        ok: false,
        blocked: true,
        imported: 0,
        skipped: 0,
        discovered: 0,
        total: galleryList.length,
        errors: [msg],
        message: msg
      };
    }

    html = await response.text();
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Network error';
    const msg = `Could not reach Facebook right now (${reason}). Existing gallery photos were kept unchanged.`;
    await saveImportMeta({
      lastAttemptAt: new Date().toISOString(),
      lastStatus: 'blocked',
      importedCount: 0,
      skippedCount: 0,
      lastMessage: msg
    });
    return {
      ok: false,
      blocked: true,
      imported: 0,
      skipped: 0,
      discovered: 0,
      total: galleryList.length,
      errors: [msg],
      message: msg
    };
  }

  const candidates = extractFacebookPhotoCandidates(html).slice(0, maxPhotos);
  if (candidates.length === 0) {
    const msg =
      'Facebook did not expose downloadable photos to this server request. Use "Upload Photo" or "Import photo from URL" in Admin Gallery to add photos.';
    await saveImportMeta({
      lastAttemptAt: new Date().toISOString(),
      lastStatus: 'blocked',
      importedCount: 0,
      skippedCount: 0,
      lastMessage: msg
    });
    return {
      ok: false,
      blocked: true,
      imported: 0,
      skipped: 0,
      discovered: 0,
      total: galleryList.length,
      errors: [],
      message: msg
    };
  }

  const existingCarousel = await readCollection<CarouselSlide[]>('carousel.json', DEFAULT_CAROUSEL);
  const carouselList = Array.isArray(existingCarousel) ? [...existingCarousel] : [];

  const existingFbIds = new Set(
    galleryList
      .map((item) => item.facebookPhotoId?.trim())
      .filter((id): id is string => Boolean(id))
  );
  const existingCarouselFbIds = new Set(
    carouselList
      .map((slide) => slide.facebookPhotoId?.trim())
      .filter((id): id is string => Boolean(id))
  );

  let nextGalleryOrder = getNextOrder(galleryList);
  let nextCarouselOrder = getNextOrder(carouselList);
  let imported = 0;
  let skipped = 0;
  const errors: string[] = [];
  const today = new Date().toISOString().split('T')[0];

  for (const candidate of candidates) {
    if (existingFbIds.has(candidate.photoId)) {
      skipped += 1;
      continue;
    }

    try {
      const downloaded = await downloadAndValidateImage(candidate.url, {
        maxBytes: MAX_IMAGE_BYTES,
        minBytes: getMinFacebookBytes(),
        timeoutMs: FETCH_TIMEOUT_MS,
        allowGif: false,
        validateUrl: async (u) => {
          if (!isAllowedFbcdnImageUrl(u)) {
            throw new Error('Blocked redirect outside fbcdn.net.');
          }
        }
      });

      const fixedFilename = `facebook-${candidate.photoId}.${downloaded.ext}`;
      const uploadRes = await uploadImageToBlob(
        'gallery',
        fixedFilename,
        downloaded.buffer,
        downloaded.mime,
        { fixedPathname: fixedFilename, allowOverwrite: false }
      );

      if (!uploadRes.ok || !uploadRes.url) {
        errors.push(`Photo ${candidate.photoId}: ${uploadRes.error || 'Upload failed.'}`);
        continue;
      }

      const galleryId = `gal-fb-${candidate.photoId}`;
      const newGalleryItem: GalleryItem = {
        id: galleryId,
        title: FACEBOOK_DEFAULT_CAPTION,
        description: `Imported from ${FACEBOOK_SOURCE}`,
        imageUrl: uploadRes.url,
        category: 'Facebook',
        status: 'active',
        date: today,
        source: FACEBOOK_SOURCE,
        order: nextGalleryOrder++,
        facebookPhotoId: candidate.photoId,
        addToCarousel: true
      };

      galleryList.push(newGalleryItem);
      existingFbIds.add(candidate.photoId);

      if (!existingCarouselFbIds.has(candidate.photoId)) {
        const newSlide: CarouselSlide = {
          id: `slide-fb-${candidate.photoId}`,
          title: 'Jamal College of Sciences, Mayar',
          subtitle: FACEBOOK_DEFAULT_CAPTION,
          imageUrl: uploadRes.url,
          badge: 'From Facebook',
          status: 'active',
          order: nextCarouselOrder++,
          source: FACEBOOK_SOURCE,
          facebookPhotoId: candidate.photoId,
          galleryId
        };
        carouselList.push(newSlide);
        existingCarouselFbIds.add(candidate.photoId);
      }

      imported += 1;
    } catch (err) {
      skipped += 1;
      if (errors.length < 5) {
        errors.push(
          `Photo ${candidate.photoId}: ${err instanceof Error ? err.message : 'Skipped.'}`
        );
      }
    }
  }

  if (imported > 0) {
    const savedGallery = await writeCollection<GalleryItem[]>('gallery.json', galleryList);
    if (!savedGallery.ok) {
      errors.push(savedGallery.error || 'Failed to save gallery.json.');
    }
    const savedCarousel = await writeCollection<CarouselSlide[]>('carousel.json', carouselList);
    if (!savedCarousel.ok) {
      errors.push(savedCarousel.error || 'Failed to save carousel.json.');
    }
  }

  const message =
    imported > 0
      ? `Imported ${imported} photo${imported === 1 ? '' : 's'} from Facebook (${skipped} skipped).`
      : skipped > 0
        ? `No new photos to import (${skipped} already imported or skipped).`
        : 'No new downloadable photos were found.';

  await saveImportMeta({
    lastAttemptAt: new Date().toISOString(),
    lastStatus: 'ok',
    importedCount: imported,
    skippedCount: skipped,
    lastMessage: message
  });

  return {
    ok: true,
    blocked: false,
    imported,
    skipped,
    discovered: candidates.length,
    total: galleryList.length,
    errors,
    message
  };
}

/**
 * Lazy, idempotent auto-import triggered on first GET /api/gallery or GET /api/carousel
 * when Blob storage is configured and no Facebook-sourced photos exist yet.
 * Cooldown prevents hammering Facebook if requests fail or get blocked.
 */
export async function maybeAutoImportFacebookPhotos(): Promise<FacebookImportResult | null> {
  if (!hasBlobToken()) return null;
  if (inFlightAutoImport) return inFlightAutoImport;

  if (Date.now() - lastAutoAttemptMemoryMs < AUTO_IMPORT_COOLDOWN_MS) {
    return null;
  }

  const run = async (): Promise<FacebookImportResult | null> => {
    try {
      const gallery = await readCollection<GalleryItem[]>('gallery.json', DEFAULT_GALLERY);
      const list = Array.isArray(gallery) ? gallery : [];
      if (list.some((item) => item.source === FACEBOOK_SOURCE)) {
        lastAutoAttemptMemoryMs = Date.now();
        return null;
      }

      const meta = await readCollection<ImportMeta>('gallery-import-meta.json', {
        lastAttemptAt: '',
        lastStatus: 'never',
        importedCount: 0,
        skippedCount: 0
      });

      if (meta?.lastAttemptAt) {
        const lastMs = Date.parse(meta.lastAttemptAt);
        if (Number.isFinite(lastMs) && Date.now() - lastMs < AUTO_IMPORT_COOLDOWN_MS) {
          lastAutoAttemptMemoryMs = lastMs;
          return null;
        }
      }

      lastAutoAttemptMemoryMs = Date.now();
      return await importPhotosFromFacebook({ maxPhotos: MAX_FACEBOOK_PHOTOS });
    } catch {
      lastAutoAttemptMemoryMs = Date.now();
      return null;
    } finally {
      inFlightAutoImport = null;
    }
  };

  inFlightAutoImport = run();
  return inFlightAutoImport;
}

/* ==========================================================================
   ADMIN MANUAL IMPORT FROM URL & FILE UPLOAD
   ========================================================================== */

export interface ManualPhotoSaveResult {
  ok: boolean;
  status: number;
  message: string;
  data?: GalleryItem;
  slide?: CarouselSlide;
}

export async function importPhotoFromUrl(input: {
  url: unknown;
  title?: unknown;
  description?: unknown;
  category?: unknown;
  addToCarousel?: unknown;
}): Promise<ManualPhotoSaveResult> {
  const rawUrl = typeof input.url === 'string' ? input.url.trim() : '';
  if (!rawUrl) {
    return { ok: false, status: 400, message: 'Please paste a valid image URL.' };
  }

  let validatedUrl: URL;
  try {
    validatedUrl = await assertSafePublicUrl(rawUrl);
  } catch (err) {
    return {
      ok: false,
      status: 400,
      message: err instanceof Error ? err.message : 'Invalid or disallowed image URL.'
    };
  }

  let downloaded: { buffer: Buffer; mime: string; ext: string; finalUrl: string };
  try {
    downloaded = await downloadAndValidateImage(validatedUrl.toString(), {
      maxBytes: MAX_IMAGE_BYTES,
      timeoutMs: FETCH_TIMEOUT_MS,
      allowGif: true,
      validateUrl: async (u) => {
        await assertSafePublicUrl(u);
      }
    });
  } catch (err) {
    return {
      ok: false,
      status: 400,
      message: err instanceof Error ? err.message : 'Could not download or validate that image URL.'
    };
  }

  let storedUrl = downloaded.finalUrl;
  if (hasBlobToken()) {
    const safeName = `url-${crypto.randomBytes(4).toString('hex')}.${downloaded.ext}`;
    const uploaded = await uploadImageToBlob(
      'gallery',
      safeName,
      downloaded.buffer,
      downloaded.mime
    );
    if (!uploaded.ok || !uploaded.url) {
      return {
        ok: false,
        status: uploaded.status ?? 503,
        message: uploaded.error || 'Failed to save imported image to storage.'
      };
    }
    storedUrl = uploaded.url;
  }

  return await appendGalleryAndOptionalCarousel({
    imageUrl: storedUrl,
    title: cleanString(input.title, 160) || 'Jamal College of Sciences, Mayar',
    description: cleanString(input.description, 1000),
    category: cleanString(input.category, 80) || 'Campus',
    source: 'url',
    addToCarousel: Boolean(input.addToCarousel)
  });
}

export async function uploadGalleryPhotoBuffer(input: {
  filename?: unknown;
  contentType?: unknown;
  dataBase64?: unknown;
  title?: unknown;
  description?: unknown;
  category?: unknown;
  addToCarousel?: unknown;
}): Promise<ManualPhotoSaveResult> {
  if (!hasBlobToken()) {
    return {
      ok: false,
      status: 503,
      message:
        'Direct file upload requires Vercel Blob storage (BLOB_READ_WRITE_TOKEN). You can paste an image URL instead.'
    };
  }

  const rawBase64 = typeof input.dataBase64 === 'string' ? input.dataBase64.trim() : '';
  if (!rawBase64) {
    return { ok: false, status: 400, message: 'No image data provided.' };
  }

  const base64Clean = rawBase64.includes(',')
    ? rawBase64.slice(rawBase64.indexOf(',') + 1).trim()
    : rawBase64;

  if (!/^[A-Za-z0-9+/=]+$/.test(base64Clean)) {
    return { ok: false, status: 400, message: 'Invalid base64 image data.' };
  }

  const buffer = Buffer.from(base64Clean, 'base64');
  if (buffer.length === 0) {
    return { ok: false, status: 400, message: 'Uploaded image file is empty.' };
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    return { ok: false, status: 413, message: 'Image must be 8 MB or smaller.' };
  }

  const format = detectImageFormat(buffer, { allowGif: false });
  if (!format) {
    return {
      ok: false,
      status: 400,
      message: 'Only valid JPG, PNG, or WEBP image files are allowed.'
    };
  }

  const rawFilename =
    typeof input.filename === 'string' && input.filename.trim()
      ? path.basename(input.filename.trim(), path.extname(input.filename.trim()))
      : 'photo';
  const safeBase = rawFilename.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 48) || 'photo';
  const safeFilename = `${safeBase}.${format.ext}`;

  const uploaded = await uploadImageToBlob('gallery', safeFilename, buffer, format.mime);
  if (!uploaded.ok || !uploaded.url) {
    return {
      ok: false,
      status: uploaded.status ?? 503,
      message: uploaded.error || 'Failed to upload image to storage.'
    };
  }

  return await appendGalleryAndOptionalCarousel({
    imageUrl: uploaded.url,
    title: cleanString(input.title, 160) || 'Jamal College of Sciences, Mayar',
    description: cleanString(input.description, 1000),
    category: cleanString(input.category, 80) || 'Campus',
    source: 'upload',
    addToCarousel: Boolean(input.addToCarousel)
  });
}

async function appendGalleryAndOptionalCarousel(params: {
  imageUrl: string;
  title: string;
  description: string;
  category: string;
  source: string;
  addToCarousel: boolean;
}): Promise<ManualPhotoSaveResult> {
  const gallery = await readCollection<GalleryItem[]>('gallery.json', DEFAULT_GALLERY);
  const galleryList = Array.isArray(gallery) ? [...gallery] : [];
  const nextOrder = getNextOrder(galleryList);

  const newItem: GalleryItem = {
    id: makeId('gal'),
    title: params.title,
    description: params.description,
    imageUrl: params.imageUrl,
    category: params.category,
    status: 'active',
    date: new Date().toISOString().split('T')[0],
    source: params.source,
    order: nextOrder,
    addToCarousel: params.addToCarousel
  };

  galleryList.push(newItem);
  const savedGallery = await writeCollection<GalleryItem[]>('gallery.json', galleryList);
  if (!savedGallery.ok) {
    return {
      ok: false,
      status: 503,
      message: savedGallery.error || 'Failed to save gallery photo.'
    };
  }

  let createdSlide: CarouselSlide | undefined;
  if (params.addToCarousel) {
    const carousel = await readCollection<CarouselSlide[]>('carousel.json', DEFAULT_CAROUSEL);
    const carouselList = Array.isArray(carousel) ? [...carousel] : [];
    createdSlide = {
      id: makeId('slide'),
      title: params.title,
      subtitle: params.description || params.title,
      imageUrl: params.imageUrl,
      badge: params.category || 'Campus',
      status: 'active',
      order: getNextOrder(carouselList),
      source: params.source,
      galleryId: newItem.id
    };
    carouselList.push(createdSlide);
    await writeCollection<CarouselSlide[]>('carousel.json', carouselList);
  }

  return {
    ok: true,
    status: 201,
    message: params.addToCarousel
      ? 'Photo added to Gallery and homepage Carousel.'
      : 'Photo added to Gallery.',
    data: newItem,
    ...(createdSlide ? { slide: createdSlide } : {})
  };
}
