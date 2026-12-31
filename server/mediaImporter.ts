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

export const FACEBOOK_IMPORT_VERSION = 3;
export const FACEBOOK_PAGE_URL = 'https://www.facebook.com/JCSmayar/photos';
export const FACEBOOK_PAGE_CANDIDATE_URLS = [
  'https://www.facebook.com/JCSmayar/photos',
  'https://m.facebook.com/JCSmayar/photos',
  'https://www.facebook.com/JCSmayar/'
] as const;

export const FACEBOOK_META_FILENAME = 'facebook-import-meta.json';
export const FACEBOOK_SOURCE = 'facebook.com/JCSmayar';
export const FACEBOOK_DEFAULT_CAPTION =
  'Jamal College of Sciences, Mayar — from our Facebook page';
export const MAX_FACEBOOK_PHOTOS = 60;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const HARD_MIN_ICON_BYTES = 10 * 1024; // True icons (< 10 KB) always skipped
export const RELAXED_MIN_PHOTO_BYTES = 15 * 1024; // >= 15 KB accepted regardless of dimensions
export const MIN_PHOTO_LONGEST_SIDE_PX = 400; // >= 400px accepted even if 10–14.9 KB
const AUTO_IMPORT_COOLDOWN_MS = 10 * 60 * 1000;
const PAGE_FETCH_TIMEOUT_MS = 3_500;
const IMAGE_FETCH_TIMEOUT_MS = 6_000;
const MAX_REDIRECTS = 5;

const DESKTOP_BROWSER_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  Accept:
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  'Cache-Control': 'no-cache',
  Pragma: 'no-cache',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Sec-Fetch-User': '?1',
  'Upgrade-Insecure-Requests': '1'
};

const MOBILE_BROWSER_HEADERS: Record<string, string> = {
  ...DESKTOP_BROWSER_HEADERS,
  'User-Agent':
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36'
};

const IMAGE_HEADERS: Record<string, string> = {
  'User-Agent': DESKTOP_BROWSER_HEADERS['User-Agent'],
  Accept: 'image/avif,image/webp,image/jpeg,image/png,image/*,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9'
};

export interface FacebookImportMeta {
  importVersion: number;
  lastAttemptAt: string;
  found: number;
  imported: number;
  skipped: number;
  error: string;
  lastStatus?: 'never' | 'ok' | 'blocked' | 'error';
}

export interface PublicFacebookImportStatus {
  lastAttemptAt: string | null;
  found: number;
  imported: number;
  skipped: number;
  error: string | null;
}

export interface FacebookImportResult {
  ok: boolean;
  blocked: boolean;
  found: number;
  imported: number;
  skipped: number;
  discovered: number;
  total: number;
  errors: string[];
  message: string;
}

export interface FacebookPhotoCandidate {
  url: string;
  preferredUrl: string;
  variantUrls: string[];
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
  nowImpl?: () => number;
}

let testDeps: MediaImporterDeps | null = null;
let inFlightAutoImport: Promise<FacebookImportResult | null> | null = null;
let inFlightStockCleanup: Promise<void> | null = null;
let inFlightSync: Promise<{ gallery: GalleryItem[]; carousel: CarouselSlide[] }> | null = null;
let lastAutoAttemptMemoryMs = 0;

export function setMediaImporterDepsForTests(deps: MediaImporterDeps | null): void {
  testDeps = deps;
  inFlightAutoImport = null;
  inFlightStockCleanup = null;
  inFlightSync = null;
  lastAutoAttemptMemoryMs = 0;
}

export function resetAutoImportState(): void {
  inFlightAutoImport = null;
  inFlightStockCleanup = null;
  inFlightSync = null;
  lastAutoAttemptMemoryMs = 0;
}

function getNow(): number {
  return testDeps?.nowImpl ? testDeps.nowImpl() : Date.now();
}

function getFetch(): FetchLike {
  return testDeps?.fetchImpl ?? globalThis.fetch;
}

function getDnsLookup(): DnsLookupLike {
  if (testDeps?.dnsLookupImpl) return testDeps.dnsLookupImpl;
  return (hostname: string) => dns.lookup(hostname, { all: true, verbatim: true });
}

/* ==========================================================================
   ONE-TIME UNSPLASH STOCK IMAGE CLEANUP MIGRATION
   ========================================================================== */

export function isUnsplashStockUrl(urlStr: unknown): boolean {
  if (typeof urlStr !== 'string' || !urlStr.trim()) return false;
  try {
    const parsed = new URL(urlStr.trim());
    const host = parsed.hostname.toLowerCase();
    return host === 'images.unsplash.com' || host.endsWith('.unsplash.com');
  } catch {
    return false;
  }
}

export async function cleanupStockMediaIfNeeded(): Promise<void> {
  if (inFlightStockCleanup) return inFlightStockCleanup;

  const run = async (): Promise<void> => {
    try {
      const [gallery, carousel] = await Promise.all([
        readCollection<GalleryItem[]>('gallery.json', DEFAULT_GALLERY),
        readCollection<CarouselSlide[]>('carousel.json', DEFAULT_CAROUSEL)
      ]);

      if (Array.isArray(gallery)) {
        const cleanedGallery = gallery.filter((item) => !isUnsplashStockUrl(item?.imageUrl));
        if (cleanedGallery.length !== gallery.length) {
          await writeCollection<GalleryItem[]>('gallery.json', cleanedGallery);
        }
      }

      if (Array.isArray(carousel)) {
        const cleanedCarousel = carousel.filter((slide) => !isUnsplashStockUrl(slide?.imageUrl));
        if (cleanedCarousel.length !== carousel.length) {
          await writeCollection<CarouselSlide[]>('carousel.json', cleanedCarousel);
        }
      }
    } catch {
      // Never break gallery/carousel endpoints on cleanup failure
    } finally {
      inFlightStockCleanup = null;
    }
  };

  inFlightStockCleanup = run();
  return inFlightStockCleanup;
}

/* ==========================================================================
   GALLERY <-> CAROUSEL MERGE & ONE-TIME SYNC MIGRATION
   ========================================================================== */

function sortItemsByOrder<T extends { order?: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const ao = typeof a.order === 'number' && Number.isFinite(a.order) ? a.order : Number.MAX_SAFE_INTEGER;
    const bo = typeof b.order === 'number' && Number.isFinite(b.order) ? b.order : Number.MAX_SAFE_INTEGER;
    return ao - bo;
  });
}

function normalizeMediaUrlKey(urlStr: unknown): string {
  return typeof urlStr === 'string' ? urlStr.trim().toLowerCase() : '';
}

function isGroupPhotoRecord(entry: {
  id?: string;
  galleryId?: string;
  imageUrl?: string;
  title?: string;
}): boolean {
  const title = (entry.title || '').trim().toLowerCase();
  const url = normalizeMediaUrlKey(entry.imageUrl);
  return (
    entry.id === 'gal-group-001' ||
    entry.id === 'slide-group-001' ||
    entry.galleryId === 'gal-group-001' ||
    url === '/images/jcs_group_photo.jpg' ||
    title === 'faculty & students group photo'
  );
}

export function mergeGalleryAndCarouselData(
  rawCarousel: CarouselSlide[],
  rawGallery: GalleryItem[]
): {
  gallery: GalleryItem[];
  carousel: CarouselSlide[];
  galleryChanged: boolean;
  carouselChanged: boolean;
} {
  let galleryChanged = false;
  let carouselChanged = false;

  const baseGalleryRaw = Array.isArray(rawGallery) ? rawGallery : [];
  const baseCarouselRaw = Array.isArray(rawCarousel) ? rawCarousel : [];

  const galleryFiltered = baseGalleryRaw.filter(
    (g) => Boolean(g?.imageUrl) && !isUnsplashStockUrl(g?.imageUrl)
  );
  if (galleryFiltered.length !== baseGalleryRaw.length) galleryChanged = true;

  const carouselFiltered = baseCarouselRaw.filter(
    (s) => Boolean(s?.imageUrl) && !isUnsplashStockUrl(s?.imageUrl)
  );
  if (carouselFiltered.length !== baseCarouselRaw.length) carouselChanged = true;

  // Preserve original group photo in gallery if it still exists in carousel.json
  const galleryList: GalleryItem[] = [...galleryFiltered];
  const groupSlide = carouselFiltered.find((s) => isGroupPhotoRecord(s));
  if (groupSlide && !galleryList.some((g) => isGroupPhotoRecord(g))) {
    const groupItem: GalleryItem = {
      id: groupSlide.galleryId || DEFAULT_GALLERY[0].id,
      title: groupSlide.title || DEFAULT_GALLERY[0].title,
      description: groupSlide.subtitle || DEFAULT_GALLERY[0].description,
      imageUrl: groupSlide.imageUrl || DEFAULT_GALLERY[0].imageUrl,
      category: 'Campus',
      status: groupSlide.status === 'hidden' ? 'hidden' : 'active',
      date: DEFAULT_GALLERY[0].date,
      source: groupSlide.source || 'local',
      order: typeof groupSlide.order === 'number' && Number.isFinite(groupSlide.order) ? groupSlide.order : 1,
      addToCarousel: true
    };
    galleryList.unshift(groupItem);
    galleryChanged = true;
  }

  // De-duplicate gallery items by id / normalized imageUrl
  const dedupedGallery: GalleryItem[] = [];
  const seenGalIds = new Set<string>();
  const seenGalUrls = new Set<string>();
  const seenGalFbIds = new Set<string>();
  for (const item of sortItemsByOrder(galleryList)) {
    const id = String(item.id || '').trim();
    const urlKey = normalizeMediaUrlKey(item.imageUrl);
    const fbId = item.facebookPhotoId?.trim();
    if ((id && seenGalIds.has(id)) || (urlKey && seenGalUrls.has(urlKey)) || (fbId && seenGalFbIds.has(fbId))) {
      galleryChanged = true;
      continue;
    }
    if (id) seenGalIds.add(id);
    if (urlKey) seenGalUrls.add(urlKey);
    if (fbId) seenGalFbIds.add(fbId);
    dedupedGallery.push(item);
  }

  // De-duplicate existing carousel slides
  const carouselList: CarouselSlide[] = [];
  const seenSlideIds = new Set<string>();
  const seenSlideGalleryIds = new Set<string>();
  const seenSlideUrls = new Set<string>();
  const seenSlideFbIds = new Set<string>();
  let hasGroupInCarousel = false;

  for (const slide of sortItemsByOrder(carouselFiltered)) {
    const id = String(slide.id || '').trim();
    const galId = slide.galleryId?.trim();
    const urlKey = normalizeMediaUrlKey(slide.imageUrl);
    const fbId = slide.facebookPhotoId?.trim();
    if (
      (id && seenSlideIds.has(id)) ||
      (urlKey && seenSlideUrls.has(urlKey)) ||
      (fbId && seenSlideFbIds.has(fbId))
    ) {
      carouselChanged = true;
      continue;
    }
    if (id) seenSlideIds.add(id);
    if (galId) seenSlideGalleryIds.add(galId);
    if (urlKey) seenSlideUrls.add(urlKey);
    if (fbId) seenSlideFbIds.add(fbId);
    if (isGroupPhotoRecord(slide)) hasGroupInCarousel = true;
    carouselList.push(slide);
  }

  let maxOrder = carouselList.reduce(
    (max, s) => (typeof s.order === 'number' && Number.isFinite(s.order) && s.order > max ? s.order : max),
    0
  );

  // Merge all active gallery items with addToCarousel=true into carousel.json
  for (const item of dedupedGallery) {
    if (item.status === 'hidden' || !item.imageUrl) continue;
    if (item.addToCarousel !== true) continue;

    const urlKey = normalizeMediaUrlKey(item.imageUrl);
    const fbId = item.facebookPhotoId?.trim();
    const targetSlideId = fbId ? `slide-fb-${fbId}` : `gal-slide-${item.id}`;

    if (
      seenSlideGalleryIds.has(item.id) ||
      seenSlideIds.has(targetSlideId) ||
      seenSlideIds.has(item.id) ||
      (fbId && seenSlideFbIds.has(fbId)) ||
      seenSlideUrls.has(urlKey) ||
      (isGroupPhotoRecord(item) && hasGroupInCarousel)
    ) {
      continue;
    }

    seenSlideIds.add(targetSlideId);
    seenSlideGalleryIds.add(item.id);
    if (fbId) seenSlideFbIds.add(fbId);
    seenSlideUrls.add(urlKey);
    if (isGroupPhotoRecord(item)) hasGroupInCarousel = true;

    maxOrder += 1;
    carouselList.push({
      id: targetSlideId,
      title: item.title || 'Jamal College of Sciences, Mayar',
      subtitle: item.description || item.title || '',
      imageUrl: item.imageUrl,
      badge: item.source === FACEBOOK_SOURCE ? 'From Facebook' : item.category || 'Campus',
      status: 'active',
      order: maxOrder,
      source: item.source,
      facebookPhotoId: fbId,
      galleryId: item.id
    });
    carouselChanged = true;
  }

  return {
    gallery: sortItemsByOrder(dedupedGallery),
    carousel: sortItemsByOrder(carouselList),
    galleryChanged,
    carouselChanged
  };
}

export async function syncCarouselAndGalleryCollections(): Promise<{
  gallery: GalleryItem[];
  carousel: CarouselSlide[];
}> {
  if (inFlightSync) return inFlightSync;

  const run = async (): Promise<{ gallery: GalleryItem[]; carousel: CarouselSlide[] }> => {
    try {
      const [rawGallery, rawCarousel] = await Promise.all([
        readCollection<GalleryItem[]>('gallery.json', DEFAULT_GALLERY),
        readCollection<CarouselSlide[]>('carousel.json', DEFAULT_CAROUSEL)
      ]);

      const merged = mergeGalleryAndCarouselData(
        Array.isArray(rawCarousel) && rawCarousel.length > 0 ? rawCarousel : DEFAULT_CAROUSEL,
        Array.isArray(rawGallery) ? rawGallery : DEFAULT_GALLERY
      );

      if (merged.galleryChanged) {
        await writeCollection<GalleryItem[]>('gallery.json', merged.gallery).catch(() => {});
      }
      if (merged.carouselChanged) {
        await writeCollection<CarouselSlide[]>('carousel.json', merged.carousel).catch(() => {});
      }

      return { gallery: merged.gallery, carousel: merged.carousel };
    } catch {
      return { gallery: DEFAULT_GALLERY, carousel: DEFAULT_CAROUSEL };
    } finally {
      inFlightSync = null;
    }
  };

  inFlightSync = run();
  return inFlightSync;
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
  return (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower.endsWith('.home.arpa') ||
    lower === 'metadata.google.internal'
  );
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
   IMAGE MAGIC BYTES, DIMENSION PARSING & DOWNLOAD
   ========================================================================== */

export function detectImageFormat(
  buffer: Buffer,
  options?: { allowGif?: boolean }
): { ext: string; mime: string } | null {
  if (!buffer || buffer.length < 12) return null;

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }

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

  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }

  if (options?.allowGif) {
    const header = buffer.subarray(0, 6).toString('ascii');
    if (header === 'GIF87a' || header === 'GIF89a') {
      return { ext: 'gif', mime: 'image/gif' };
    }
  }

  return null;
}

export function getImageDimensions(buffer: Buffer): { width: number; height: number } | null {
  if (!buffer || buffer.length < 12) return null;

  // PNG: width @ 16..19, height @ 20..23
  if (
    buffer.length >= 24 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    const width = buffer.readUInt32BE(16);
    const height = buffer.readUInt32BE(20);
    if (width > 0 && height > 0) return { width, height };
    return null;
  }

  // WEBP
  if (
    buffer.length >= 30 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    const chunkType = buffer.subarray(12, 16).toString('ascii');
    if (chunkType === 'VP8X' && buffer.length >= 30) {
      const width = 1 + (buffer[24] | (buffer[25] << 8) | (buffer[26] << 16));
      const height = 1 + (buffer[27] | (buffer[28] << 8) | (buffer[29] << 16));
      if (width > 0 && height > 0) return { width, height };
    } else if (chunkType === 'VP8L' && buffer.length >= 25) {
      const bits = buffer.readUInt32LE(21);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >> 14) & 0x3fff) + 1;
      if (width > 0 && height > 0) return { width, height };
    } else if (chunkType === 'VP8 ' && buffer.length >= 30) {
      if (buffer[23] === 0x9d && buffer[24] === 0x01 && buffer[25] === 0x2a) {
        const width = buffer.readUInt16LE(26) & 0x3fff;
        const height = buffer.readUInt16LE(28) & 0x3fff;
        if (width > 0 && height > 0) return { width, height };
      }
    }
    return null;
  }

  // JPEG SOF markers
  if (buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2;
    while (offset + 4 <= buffer.length) {
      if (buffer[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      while (offset < buffer.length && buffer[offset] === 0xff) {
        offset += 1;
      }
      if (offset >= buffer.length) break;
      const marker = buffer[offset];
      offset += 1;

      if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;

      if (offset + 2 > buffer.length) break;
      const segLen = buffer.readUInt16BE(offset);
      if (segLen < 2 || offset + segLen > buffer.length) break;

      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);

      if (isSof && offset + 7 <= buffer.length) {
        const height = buffer.readUInt16BE(offset + 3);
        const width = buffer.readUInt16BE(offset + 5);
        if (width > 0 && height > 0) return { width, height };
        break;
      }
      offset += segLen;
    }
  }

  return null;
}

export function isAcceptableFacebookPhotoBuffer(
  buffer: Buffer,
  options?: { overrideMinBytes?: number }
): { ok: true } | { ok: false; reason: string } {
  if (typeof options?.overrideMinBytes === 'number') {
    if (buffer.length < options.overrideMinBytes) {
      return {
        ok: false,
        reason: 'Image is too small and appears to be a thumbnail or icon.'
      };
    }
    return { ok: true };
  }

  // Always skip true icons (< 10 KB)
  if (buffer.length < HARD_MIN_ICON_BYTES) {
    return {
      ok: false,
      reason: `Image is too small (${Math.round(buffer.length / 1024)}KB < 10KB) and appears to be an icon.`
    };
  }

  // Accept >= 15 KB unconditionally
  if (buffer.length >= RELAXED_MIN_PHOTO_BYTES) {
    return { ok: true };
  }

  // Accept 10–14.9 KB if known longest side >= 400px
  const dims = getImageDimensions(buffer);
  if (dims && Math.max(dims.width, dims.height) >= MIN_PHOTO_LONGEST_SIDE_PX) {
    return { ok: true };
  }

  return {
    ok: false,
    reason: 'Image is too small and appears to be a thumbnail or icon.'
  };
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
    facebookSizeCheck?: boolean;
    allowGif?: boolean;
    validateUrl: (u: string) => Promise<void>;
  }
): Promise<{ buffer: Buffer; mime: string; ext: string; finalUrl: string }> {
  const maxBytes = options.maxBytes ?? MAX_IMAGE_BYTES;
  const timeoutMs = options.timeoutMs ?? IMAGE_FETCH_TIMEOUT_MS;

  const { response, finalUrl } = await safeFetchWithRedirects(url, {
    headers: IMAGE_HEADERS,
    timeoutMs,
    validateUrl: options.validateUrl
  });

  if (!response.ok) {
    throw new Error(`Image server returned status ${response.status}.`);
  }

  const rawHeaderMime = (response.headers.get('content-type') || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (!rawHeaderMime.startsWith('image/')) {
    throw new Error('The URL did not return an image file.');
  }

  const buffer = await readResponseWithCap(response, maxBytes);
  const format = detectImageFormat(buffer, { allowGif: options.allowGif ?? true });
  if (!format) {
    throw new Error('Unsupported or invalid image file content (only JPG, PNG, WEBP, GIF allowed).');
  }

  if (options.facebookSizeCheck) {
    const sizeCheck = isAcceptableFacebookPhotoBuffer(buffer, {
      overrideMinBytes: options.minBytes
    });
    if (sizeCheck.ok === false) {
      throw new Error(sizeCheck.reason);
    }
  } else if (options.minBytes && buffer.length < options.minBytes) {
    throw new Error('Image is too small and appears to be a thumbnail or icon.');
  }

  const normalizedMime =
    rawHeaderMime === 'image/jpg'
      ? 'image/jpeg'
      : /^image\/(?:jpeg|png|webp|gif)$/.test(rawHeaderMime)
        ? rawHeaderMime
        : format.mime;

  return { buffer, mime: normalizedMime, ext: format.ext, finalUrl };
}

/* ==========================================================================
   FACEBOOK HTML / RELAY JSON PARSING, VARIANT SELECTION & SIZE UPGRADES
   ========================================================================== */

const JSON_HEX_MAP: Record<string, string> = {
  u0025: '%',
  u0026: '&',
  u002f: '/',
  u003d: '=',
  u003f: '?',
  u003a: ':',
  u003c: '<',
  u003e: '>'
};

function decodeHtmlAndJsonEscapesOnce(input: string): string {
  return input
    .replace(/\\(\\|\/|"|u00(?:25|26|2f|3d|3f|3a|3c|3e))/gi, (_m, seq: string) => {
      if (seq === '\\') return '\\';
      if (seq === '/') return '/';
      if (seq === '"') return '"';
      return JSON_HEX_MAP[seq.toLowerCase()] ?? _m;
    })
    .replace(/&amp;/gi, '&')
    .replace(/&#0*38;/gi, '&')
    .replace(/&#x0*26;/gi, '&')
    .replace(/&#x0*2f;/gi, '/')
    .replace(/&#0*47;/gi, '/')
    .replace(/&#x0*3d;/gi, '=')
    .replace(/&#0*61;/gi, '=');
}

function decodeHtmlAndJsonEscapes(input: string): string {
  // Up to 3 atomic passes handle single- and doubly/triply-escaped Relay / __bbox JSON strings cleanly
  let current = input;
  for (let i = 0; i < 3; i += 1) {
    const next = decodeHtmlAndJsonEscapesOnce(current);
    if (next === current) break;
    current = next;
  }
  return current;
}

export function stripCropParams(urlStr: string): string {
  try {
    const parsed = new URL(urlStr);
    const hadCrop =
      parsed.searchParams.has('stp') ||
      parsed.searchParams.has('cstp') ||
      parsed.searchParams.has('ctp');
    if (!hadCrop) return urlStr;
    parsed.searchParams.delete('stp');
    parsed.searchParams.delete('cstp');
    parsed.searchParams.delete('ctp');
    return parsed.toString();
  } catch {
    return urlStr;
  }
}

export function rewriteUrlForLargerImage(urlStr: string): string {
  try {
    const parsed = new URL(urlStr);
    parsed.searchParams.delete('ctp');
    parsed.searchParams.delete('cstp');

    const stp = parsed.searchParams.get('stp');
    if (stp) {
      let nextStp = stp
        .replace(/(?:^|_)c\d+(?:\.\d+)?[a-z]*(?:\.\d+[a-z]*)*_/gi, '_')
        .replace(/^_+|_+$/g, '');

      if (/dst-jpg/i.test(nextStp)) {
        nextStp = nextStp.replace(/dst-jpg_[sp]\d{2,4}x\d{2,4}/gi, 'dst-jpg_s2048x2048');
        if (!/s2048x2048/i.test(nextStp)) {
          nextStp = nextStp.replace(/([sp])\d{2,4}x\d{2,4}/gi, 's2048x2048');
        }
      } else {
        nextStp = nextStp.replace(/([sp])\d{2,4}x\d{2,4}/gi, 's2048x2048');
      }

      if (nextStp) {
        parsed.searchParams.set('stp', nextStp);
      } else {
        parsed.searchParams.delete('stp');
      }
    }

    parsed.pathname = parsed.pathname.replace(/\/[sp]\d{2,4}x\d{2,4}\//gi, '/s2048x2048/');
    return parsed.toString();
  } catch {
    return urlStr;
  }
}

function isLikelyTinyOrChromeImage(urlStr: string): boolean {
  const lower = urlStr.toLowerCase();
  if (lower.includes('static.xx.fbcdn.net')) return true;
  if (lower.includes('t1.30497-1')) return true; // default silhouette avatar
  if (lower.includes('t39.30808-1')) return true; // profile avatar directory
  if (lower.includes('rsrc.php')) return true;
  if (lower.includes('emoji.php')) return true;
  if (lower.includes('/cp0/') && /_(?:s|p)(?:50|60|64|75|80|100|120|130|160)x/.test(lower)) {
    return true;
  }

  const dimMatch = lower.match(/(?:^|[/_.-])([sp])(\d{2,4})x(\d{2,4})(?:[/_.-]|$)/);
  if (dimMatch) {
    const w = Number(dimMatch[2]);
    const h = Number(dimMatch[3]);
    if (Number.isFinite(w) && Number.isFinite(h) && Math.max(w, h) <= 160) {
      return true;
    }
  }

  if (/dst-jpg_[sp](?:50|60|64|75|80|100|110|120|130|160)(?:[^0-9]|$)/.test(lower)) {
    return true;
  }

  return false;
}

function extractPhotoIdFromUrl(urlStr: string): string {
  try {
    const parsed = new URL(urlStr);
    const filename = path.basename(parsed.pathname);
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

  if (lower.includes('t39.30808-6')) score += 1200;
  else if (lower.includes('t39.30808')) score += 1000;

  if (!lower.includes('stp=') && !lower.includes('cstp=') && !lower.includes('ctp=')) {
    score += 500;
  }

  const dimMatch = lower.match(/(?:^|[/_.-])([sp])(\d{2,4})x(\d{2,4})(?:[/_.-]|$)/);
  if (dimMatch) {
    const w = Number(dimMatch[2]);
    const h = Number(dimMatch[3]);
    if (Number.isFinite(w) && Number.isFinite(h)) {
      score += Math.min(w * h, 5_000_000) / 5_000;
    }
  } else {
    score += 400;
  }

  if (lower.includes('nc_cat=')) score += 10;
  return score;
}

function buildVariantUrlsForPhoto(variants: Array<{ url: string; score: number }>): string[] {
  const sorted = [...variants].sort((a, b) => b.score - a.score);
  const topUrl = sorted[0]?.url;
  const out: string[] = [];
  const seen = new Set<string>();

  const push = (u: string) => {
    if (u && isAllowedFbcdnImageUrl(u) && !seen.has(u)) {
      seen.add(u);
      out.push(u);
    }
  };

  if (topUrl) {
    push(rewriteUrlForLargerImage(topUrl));
    push(stripCropParams(topUrl));
  }
  for (const v of sorted) {
    push(v.url);
    push(stripCropParams(v.url));
  }
  return out;
}

export function extractFacebookPhotoCandidates(rawHtml: string): FacebookPhotoCandidate[] {
  if (!rawHtml || typeof rawHtml !== 'string') return [];

  const decoded = decodeHtmlAndJsonEscapes(rawHtml);
  const urlRegex = /https:\/\/scontent[a-z0-9.-]*\.fbcdn\.net\/[^\s"'<>\\,)]+/gi;
  const matches = decoded.match(urlRegex) || [];

  const order: string[] = [];
  const variantsById = new Map<string, Array<{ url: string; score: number }>>();

  for (const raw of matches) {
    const cleaned = raw.replace(/[",;.)\]}>]+$/g, '');
    if (!isAllowedFbcdnImageUrl(cleaned)) continue;
    if (isLikelyTinyOrChromeImage(cleaned)) continue;
    if (!/\.(?:jpe?g|png|webp)(?:$|\?)/i.test(cleaned)) continue;

    const photoId = extractPhotoIdFromUrl(cleaned);
    const score = scoreCandidateUrl(cleaned);

    let list = variantsById.get(photoId);
    if (!list) {
      list = [];
      variantsById.set(photoId, list);
      order.push(photoId);
    }
    if (!list.some((item) => item.url === cleaned)) {
      list.push({ url: cleaned, score });
    }
  }

  return order.map((photoId) => {
    const variants = variantsById.get(photoId)!;
    const sorted = [...variants].sort((a, b) => b.score - a.score);
    const variantUrls = buildVariantUrlsForPhoto(sorted);
    return {
      photoId,
      url: sorted[0].url,
      preferredUrl: variantUrls[0] || sorted[0].url,
      variantUrls,
      score: sorted[0].score
    };
  });
}

function isLoginWallResponse(finalUrl: string, html: string): boolean {
  const lowerUrl = finalUrl.toLowerCase();
  if (lowerUrl.includes('/login') || lowerUrl.includes('/checkpoint')) {
    return true;
  }
  const lower = html.toLowerCase();
  return (
    lower.includes('you must log in to continue') ||
    lower.includes('log in to facebook') ||
    lower.includes('id="login_form"') ||
    lower.includes('action="/login')
  );
}

/* ==========================================================================
   META PERSISTENCE & PUBLIC STATUS (NO SECRETS)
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

async function saveImportMeta(meta: FacebookImportMeta): Promise<void> {
  lastAutoAttemptMemoryMs = getNow();
  await writeCollection<FacebookImportMeta>(FACEBOOK_META_FILENAME, meta).catch(() => {});
}

export async function getFacebookImportStatus(): Promise<PublicFacebookImportStatus> {
  try {
    const meta = await readCollection<FacebookImportMeta>(FACEBOOK_META_FILENAME, {
      importVersion: 0,
      lastAttemptAt: '',
      found: 0,
      imported: 0,
      skipped: 0,
      error: '',
      lastStatus: 'never'
    });
    const lastAttemptAt = meta?.lastAttemptAt ? String(meta.lastAttemptAt) : null;
    const found = typeof meta?.found === 'number' && Number.isFinite(meta.found) ? meta.found : 0;
    const imported = typeof meta?.imported === 'number' && Number.isFinite(meta.imported) ? meta.imported : 0;
    const skipped = typeof meta?.skipped === 'number' && Number.isFinite(meta.skipped) ? meta.skipped : 0;
    const error = meta?.error ? cleanString(meta.error, 400) : null;
    return { lastAttemptAt, found, imported, skipped, error };
  } catch {
    return { lastAttemptAt: null, found: 0, imported: 0, skipped: 0, error: null };
  }
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
}

/* ==========================================================================
   FACEBOOK FETCH & IMPORT OPERATIONS
   ========================================================================== */

async function fetchFacebookPhotoCandidatesMultiUrl(maxPhotos: number): Promise<{
  candidates: FacebookPhotoCandidate[];
  errorSummary: string;
}> {
  const attemptDiagnostics: string[] = [];

  for (const targetUrl of FACEBOOK_PAGE_CANDIDATE_URLS) {
    const isMobile = targetUrl.startsWith('https://m.facebook.com');
    const label = targetUrl.replace(/^https:\/\//, '');

    try {
      const { response, finalUrl } = await safeFetchWithRedirects(targetUrl, {
        headers: isMobile ? MOBILE_BROWSER_HEADERS : DESKTOP_BROWSER_HEADERS,
        timeoutMs: PAGE_FETCH_TIMEOUT_MS,
        validateUrl: async (u) => {
          if (!isAllowedFacebookPageUrl(u)) {
            throw new Error('Blocked redirect outside facebook.com.');
          }
        }
      });

      if (!response.ok) {
        attemptDiagnostics.push(`${label}: HTTP ${response.status}`);
        continue;
      }

      const html = await response.text();
      const candidates = extractFacebookPhotoCandidates(html).slice(0, maxPhotos);
      if (candidates.length > 0) {
        return { candidates, errorSummary: '' };
      }

      if (isLoginWallResponse(finalUrl, html)) {
        attemptDiagnostics.push(`${label}: login wall detected`);
      } else {
        attemptDiagnostics.push(`${label}: no downloadable photo URLs found`);
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'network error';
      attemptDiagnostics.push(`${label}: ${reason}`);
    }
  }

  return {
    candidates: [],
    errorSummary: `Facebook did not expose downloadable photos (${attemptDiagnostics.join('; ')}).`
  };
}

async function downloadFacebookCandidateImage(candidate: FacebookPhotoCandidate) {
  const urlsToTry =
    candidate.variantUrls && candidate.variantUrls.length > 0
      ? candidate.variantUrls
      : [candidate.preferredUrl, candidate.url].filter(Boolean);

  let lastErr: unknown;
  for (const target of urlsToTry) {
    try {
      return await downloadAndValidateImage(target, {
        maxBytes: MAX_IMAGE_BYTES,
        minBytes: testDeps?.minFacebookBytes,
        facebookSizeCheck: true,
        timeoutMs: IMAGE_FETCH_TIMEOUT_MS,
        allowGif: false,
        validateUrl: async (u) => {
          if (!isAllowedFbcdnImageUrl(u)) {
            throw new Error('Blocked redirect outside fbcdn.net.');
          }
        }
      });
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error('Failed to download Facebook image.');
}

export function isFbcdnFallbackUrl(urlStr: unknown): boolean {
  if (typeof urlStr !== 'string' || !urlStr.trim()) return false;
  try {
    const parsed = new URL(urlStr.trim());
    return parsed.hostname.toLowerCase().endsWith('.fbcdn.net');
  } catch {
    return false;
  }
}

export async function importPhotosFromFacebook(options?: {
  force?: boolean;
  maxPhotos?: number;
}): Promise<FacebookImportResult> {
  const maxPhotos = Math.min(Math.max(options?.maxPhotos ?? MAX_FACEBOOK_PHOTOS, 1), MAX_FACEBOOK_PHOTOS);

  await cleanupStockMediaIfNeeded();

  const existingGallery = await readCollection<GalleryItem[]>('gallery.json', DEFAULT_GALLERY);
  const galleryList = Array.isArray(existingGallery)
    ? existingGallery.filter((item) => !isUnsplashStockUrl(item?.imageUrl))
    : [];

  if (!hasBlobToken()) {
    return {
      ok: false,
      blocked: false,
      found: 0,
      imported: 0,
      skipped: 0,
      discovered: 0,
      total: galleryList.length,
      errors: [],
      message:
        'Facebook import requires Vercel Blob storage (BLOB_READ_WRITE_TOKEN). On local dev you can add photos by URL.'
    };
  }

  const { candidates, errorSummary } = await fetchFacebookPhotoCandidatesMultiUrl(maxPhotos);
  if (candidates.length === 0) {
    const cleanError = cleanString(errorSummary, 400);
    await saveImportMeta({
      importVersion: FACEBOOK_IMPORT_VERSION,
      lastAttemptAt: new Date(getNow()).toISOString(),
      found: 0,
      imported: 0,
      skipped: 0,
      error: cleanError,
      lastStatus: 'blocked'
    });
    return {
      ok: false,
      blocked: true,
      found: 0,
      imported: 0,
      skipped: 0,
      discovered: 0,
      total: galleryList.length,
      errors: [cleanError],
      message: `${cleanError} Use "Upload Photo" or "Import photo from URL" in Admin Gallery to add photos.`
    };
  }

  const existingCarousel = await readCollection<CarouselSlide[]>('carousel.json', DEFAULT_CAROUSEL);
  const carouselList = Array.isArray(existingCarousel)
    ? existingCarousel.filter((slide) => !isUnsplashStockUrl(slide?.imageUrl))
    : [];

  const existingByFbId = new Map<string, GalleryItem>();
  for (const item of galleryList) {
    const fbId = item.facebookPhotoId?.trim();
    if (fbId && !existingByFbId.has(fbId)) {
      existingByFbId.set(fbId, item);
    }
  }

  const existingCarouselByFbId = new Map<string, CarouselSlide>();
  for (const slide of carouselList) {
    const fbId = slide.facebookPhotoId?.trim();
    if (fbId && !existingCarouselByFbId.has(fbId)) {
      existingCarouselByFbId.set(fbId, slide);
    }
  }

  let nextGalleryOrder = getNextOrder(galleryList);
  let nextCarouselOrder = getNextOrder(carouselList);
  let imported = 0;
  let upgraded = 0;
  let skipped = 0;
  let mutated = false;
  const errors: string[] = [];
  const today = new Date().toISOString().split('T')[0];

  const pendingCandidates: Array<{ candidate: FacebookPhotoCandidate; existingItem?: GalleryItem }> = [];
  const seenCandidateIds = new Set<string>();
  for (const candidate of candidates) {
    if (seenCandidateIds.has(candidate.photoId)) {
      skipped += 1;
      continue;
    }
    seenCandidateIds.add(candidate.photoId);

    const existingItem = existingByFbId.get(candidate.photoId);
    if (existingItem && !isFbcdnFallbackUrl(existingItem.imageUrl)) {
      skipped += 1;
      continue;
    }
    pendingCandidates.push({ candidate, existingItem });
  }

  const BATCH_SIZE = 4;
  for (let i = 0; i < pendingCandidates.length; i += BATCH_SIZE) {
    const batch = pendingCandidates.slice(i, i + BATCH_SIZE);
    const batchResults = await Promise.all(
      batch.map(async ({ candidate, existingItem }) => {
        try {
          const downloaded = await downloadFacebookCandidateImage(candidate);
          const fixedFilename = `facebook-${candidate.photoId}.${downloaded.ext}`;
          const uploadRes = await uploadImageToBlob(
            'gallery',
            fixedFilename,
            downloaded.buffer,
            downloaded.mime,
            { fixedPathname: fixedFilename, allowOverwrite: true }
          );

          if (uploadRes.ok && uploadRes.url) {
            return {
              ok: true as const,
              photoId: candidate.photoId,
              url: uploadRes.url,
              existingItem,
              usedFallback: false as const,
              warning: ''
            };
          }

          const uploadErr = uploadRes.error || 'Upload failed.';
          const fallbackUrl = isAllowedFbcdnImageUrl(downloaded.finalUrl)
            ? downloaded.finalUrl
            : candidate.url;
          const warning = `Photo ${candidate.photoId}: ${uploadErr}`;
          console.warn(`[Facebook Import] Blob put failed for ${candidate.photoId}; using direct fbcdn fallback (${uploadErr})`);

          return {
            ok: true as const,
            photoId: candidate.photoId,
            url: fallbackUrl,
            existingItem,
            usedFallback: true as const,
            warning
          };
        } catch (err) {
          return {
            ok: false as const,
            skipped: true as const,
            photoId: candidate.photoId,
            error: `Photo ${candidate.photoId}: ${err instanceof Error ? err.message : 'Skipped.'}`
          };
        }
      })
    );

    for (const res of batchResults) {
      if (!res.ok) {
        if (res.skipped) skipped += 1;
        if (errors.length < 5) errors.push(res.error);
        continue;
      }

      if (res.warning && errors.length < 5) {
        errors.push(res.warning);
      }

      if (res.existingItem) {
        if (!res.usedFallback && res.existingItem.imageUrl !== res.url) {
          res.existingItem.imageUrl = res.url;
          const slide = existingCarouselByFbId.get(res.photoId);
          if (slide) {
            slide.imageUrl = res.url;
          }
          upgraded += 1;
          mutated = true;
        } else {
          skipped += 1;
        }
        continue;
      }

      const galleryId = `gal-fb-${res.photoId}`;
      const newItem: GalleryItem = {
        id: galleryId,
        title: FACEBOOK_DEFAULT_CAPTION,
        description: `Imported from ${FACEBOOK_SOURCE}`,
        imageUrl: res.url,
        category: 'Facebook',
        status: 'active',
        date: today,
        source: FACEBOOK_SOURCE,
        order: nextGalleryOrder++,
        facebookPhotoId: res.photoId,
        addToCarousel: true
      };
      galleryList.push(newItem);
      existingByFbId.set(res.photoId, newItem);

      if (!existingCarouselByFbId.has(res.photoId)) {
        const newSlide: CarouselSlide = {
          id: `slide-fb-${res.photoId}`,
          title: 'Jamal College of Sciences, Mayar',
          subtitle: FACEBOOK_DEFAULT_CAPTION,
          imageUrl: res.url,
          badge: 'From Facebook',
          status: 'active',
          order: nextCarouselOrder++,
          source: FACEBOOK_SOURCE,
          facebookPhotoId: res.photoId,
          galleryId
        };
        carouselList.push(newSlide);
        existingCarouselByFbId.set(res.photoId, newSlide);
      }

      imported += 1;
      mutated = true;
    }
  }

  if (mutated) {
    const savedGallery = await writeCollection<GalleryItem[]>('gallery.json', galleryList);
    if (!savedGallery.ok) {
      errors.push(savedGallery.error || 'Failed to save gallery.json.');
    }
    const savedCarousel = await writeCollection<CarouselSlide[]>('carousel.json', carouselList);
    if (!savedCarousel.ok) {
      errors.push(savedCarousel.error || 'Failed to save carousel.json.');
    }
  }

  const totalAffected = imported + upgraded;
  const message =
    imported > 0
      ? `Imported ${imported} photo${imported === 1 ? '' : 's'} from Facebook (${skipped} skipped).`
      : upgraded > 0
        ? `Upgraded ${upgraded} Facebook photo${upgraded === 1 ? '' : 's'} to Blob storage.`
        : skipped > 0
          ? `No new photos to import (${skipped} already imported or skipped).`
          : 'No new downloadable photos were found.';

  await saveImportMeta({
    importVersion: FACEBOOK_IMPORT_VERSION,
    lastAttemptAt: new Date(getNow()).toISOString(),
    found: candidates.length,
    imported: totalAffected,
    skipped,
    error: errors.length > 0 ? cleanString(errors[0], 400) : '',
    lastStatus: 'ok'
  });

  return {
    ok: true,
    blocked: false,
    found: candidates.length,
    imported: totalAffected,
    skipped,
    discovered: candidates.length,
    total: galleryList.length,
    errors,
    message
  };
}

/**
 * Lazy, idempotent auto-import triggered on GET /api/gallery or GET /api/carousel
 * when Blob storage is configured and no Facebook-sourced photos exist yet (or fallback URLs await Blob upgrade on a new version).
 * Cooldown (10 min) automatically resets whenever FACEBOOK_IMPORT_VERSION bumps.
 */
export async function maybeAutoImportFacebookPhotos(): Promise<FacebookImportResult | null> {
  if (!hasBlobToken()) return null;
  if (inFlightAutoImport) return inFlightAutoImport;

  const run = async (): Promise<FacebookImportResult | null> => {
    try {
      await cleanupStockMediaIfNeeded();

      const gallery = await readCollection<GalleryItem[]>('gallery.json', DEFAULT_GALLERY);
      const list = Array.isArray(gallery) ? gallery : [];
      const hasFbItems = list.some((item) => item.source === FACEBOOK_SOURCE);
      const hasFbcdnFallbacks = list.some(
        (item) => item.source === FACEBOOK_SOURCE && isFbcdnFallbackUrl(item.imageUrl)
      );

      const meta = await readCollection<FacebookImportMeta>(FACEBOOK_META_FILENAME, {
        importVersion: 0,
        lastAttemptAt: '',
        found: 0,
        imported: 0,
        skipped: 0,
        error: '',
        lastStatus: 'never'
      });

      const sameVersion = meta?.importVersion === FACEBOOK_IMPORT_VERSION;
      if (hasFbItems && (sameVersion || !hasFbcdnFallbacks)) {
        lastAutoAttemptMemoryMs = getNow();
        return null;
      }

      const nowMs = getNow();

      if (sameVersion) {
        if (meta?.lastAttemptAt) {
          const lastMs = Date.parse(meta.lastAttemptAt);
          if (Number.isFinite(lastMs) && nowMs - lastMs < AUTO_IMPORT_COOLDOWN_MS) {
            return null;
          }
        } else if (
          lastAutoAttemptMemoryMs > 0 &&
          nowMs - lastAutoAttemptMemoryMs < AUTO_IMPORT_COOLDOWN_MS
        ) {
          return null;
        }
      }

      lastAutoAttemptMemoryMs = nowMs;
      return await importPhotosFromFacebook({ maxPhotos: MAX_FACEBOOK_PHOTOS });
    } catch {
      lastAutoAttemptMemoryMs = getNow();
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
      timeoutMs: IMAGE_FETCH_TIMEOUT_MS,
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
