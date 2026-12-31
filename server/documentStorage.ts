import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { ApplicationDocumentMetadata } from '../src/types.js';
import { hasBlobToken, isServerlessEnv } from './dataStore.js';

export type DocumentStorageMode = 'mongodb' | 'blob-fallback';

export interface CompressedDocumentResult {
  buffer: Buffer;
  mimeType: string;
  ext: string;
  sizeBefore: number;
  sizeAfter: number;
  compressionRatio: number;
  compressionMethod: ApplicationDocumentMetadata['compressionMethod'];
  compressionSkipped?: string;
}

export interface StoredDocumentResult {
  storageBackend: 'mongodb' | 'blob' | 'local';
  storedFileName: string;
  pathname?: string;
  gridFsId?: string;
}

export interface DocumentStorageTestAdapter {
  store?: (input: {
    docId: string;
    applicationId: string;
    announcementId: string;
    studentName: string;
    requirementId: string;
    label: string;
    storedFileName: string;
    mimeType: string;
    buffer: Buffer;
    metadata: Omit<ApplicationDocumentMetadata, 'pathname' | 'gridFsId' | 'storageBackend'>;
  }) => Promise<StoredDocumentResult>;
  read?: (doc: ApplicationDocumentMetadata) => Promise<{ buffer: Buffer; mimeType: string } | null>;
  remove?: (doc: ApplicationDocumentMetadata) => Promise<void>;
}

let testAdapter: DocumentStorageTestAdapter | null = null;
const memoryFallbackStore = new Map<string, { buffer: Buffer; mimeType: string }>();

export function setDocumentStorageTestAdapter(adapter: DocumentStorageTestAdapter | null): void {
  testAdapter = adapter;
  memoryFallbackStore.clear();
}

export function getMongoUri(): string {
  const uri = process.env.MONGODB_URI?.trim() || process.env.MONGO_URL?.trim() || '';
  return uri;
}

export function getDocumentStorageMode(): DocumentStorageMode {
  return getMongoUri() ? 'mongodb' : 'blob-fallback';
}

function sanitizeErrorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : 'Storage operation error.';
  return msg
    .replace(/mongodb(?:\+srv)?:\/\/[^\s]+/gi, 'mongodb://[REDACTED]')
    .replace(/vercel_blob_[a-z0-9_]+/gi, '[REDACTED_TOKEN]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .slice(0, 220);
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

/* ==========================================================================
   DOCUMENT COMPRESSION (Images via sharp, PDFs via pdf-lib, safe fallback)
   ========================================================================== */

export async function compressDocumentBuffer(params: {
  buffer: Buffer;
  detectedKind: 'pdf' | 'jpeg' | 'png';
  ext: string;
  mimeType: string;
}): Promise<CompressedDocumentResult> {
  const { buffer, detectedKind, ext, mimeType } = params;
  const sizeBefore = buffer.length;

  if (detectedKind === 'jpeg' || detectedKind === 'png') {
    try {
      const sharpModule = await import('sharp');
      const sharpFn = sharpModule.default;
      const base = sharpFn(buffer, { failOn: 'none' })
        .rotate()
        .resize({
          width: 1600,
          height: 1600,
          fit: 'inside',
          withoutEnlargement: true
        });

      let bestBuffer: Buffer | null = null;
      let bestMime = mimeType;
      let bestExt = ext;
      let bestMethod: ApplicationDocumentMetadata['compressionMethod'] = 'original';

      if (detectedKind === 'jpeg') {
        const jpegOut = await base.clone().jpeg({ quality: 80, progressive: true }).toBuffer();
        const webpOut = await base.clone().webp({ quality: 80 }).toBuffer();
        if (jpegOut.length <= webpOut.length) {
          bestBuffer = jpegOut;
          bestMime = 'image/jpeg';
          bestExt = ext === 'jpeg' ? 'jpeg' : 'jpg';
          bestMethod = 'sharp-jpeg';
        } else {
          bestBuffer = webpOut;
          bestMime = 'image/webp';
          bestExt = 'webp';
          bestMethod = 'sharp-webp';
        }
      } else {
        const pngOut = await base.clone().png({ compressionLevel: 9, palette: true }).toBuffer();
        const webpOut = await base.clone().webp({ quality: 80 }).toBuffer();
        if (webpOut.length <= pngOut.length) {
          bestBuffer = webpOut;
          bestMime = 'image/webp';
          bestExt = 'webp';
          bestMethod = 'sharp-webp';
        } else {
          bestBuffer = pngOut;
          bestMime = 'image/png';
          bestExt = 'png';
          bestMethod = 'sharp-png';
        }
      }

      if (bestBuffer && bestBuffer.length > 0 && bestBuffer.length < sizeBefore) {
        return {
          buffer: bestBuffer,
          mimeType: bestMime,
          ext: bestExt,
          sizeBefore,
          sizeAfter: bestBuffer.length,
          compressionRatio: Number((bestBuffer.length / sizeBefore).toFixed(3)),
          compressionMethod: bestMethod
        };
      }

      return {
        buffer,
        mimeType,
        ext,
        sizeBefore,
        sizeAfter: sizeBefore,
        compressionRatio: 1,
        compressionMethod: 'original',
        compressionSkipped: 'Original file was already smaller than compressed output.'
      };
    } catch {
      return {
        buffer,
        mimeType,
        ext,
        sizeBefore,
        sizeAfter: sizeBefore,
        compressionRatio: 1,
        compressionMethod: 'original',
        compressionSkipped: 'Image compression skipped safely; original file stored.'
      };
    }
  }

  // PDF optimization via pdf-lib (useObjectStreams + strip redundant metadata)
  try {
    const { PDFDocument } = await import('pdf-lib');
    const pdfDoc = await PDFDocument.load(buffer, {
      ignoreEncryption: true,
      updateMetadata: false
    });
    pdfDoc.setTitle('');
    pdfDoc.setAuthor('');
    pdfDoc.setSubject('');
    pdfDoc.setKeywords([]);
    pdfDoc.setCreator('');
    pdfDoc.setProducer('');

    const savedBytes = await pdfDoc.save({
      useObjectStreams: true,
      addDefaultPage: false
    });
    const outBuffer = Buffer.from(savedBytes);

    if (outBuffer.length > 0 && outBuffer.length < sizeBefore) {
      return {
        buffer: outBuffer,
        mimeType: 'application/pdf',
        ext: 'pdf',
        sizeBefore,
        sizeAfter: outBuffer.length,
        compressionRatio: Number((outBuffer.length / sizeBefore).toFixed(3)),
        compressionMethod: 'pdf-lib'
      };
    }

    return {
      buffer,
      mimeType: 'application/pdf',
      ext: 'pdf',
      sizeBefore,
      sizeAfter: sizeBefore,
      compressionRatio: 1,
      compressionMethod: 'original',
      compressionSkipped: 'PDF already optimized; original file stored.'
    };
  } catch {
    return {
      buffer,
      mimeType: 'application/pdf',
      ext: 'pdf',
      sizeBefore,
      sizeAfter: sizeBefore,
      compressionRatio: 1,
      compressionMethod: 'original',
      compressionSkipped: 'PDF optimization skipped safely; original file stored.'
    };
  }
}

/* ==========================================================================
   MONGODB GRIDFS CONNECTION HELPER (Lazy on-demand, cached per runtime)
   ========================================================================== */

interface CachedMongo {
  uri: string;
  clientPromise: Promise<import('mongodb').MongoClient>;
}

const globalForMongo = globalThis as typeof globalThis & { __jcsMongoCache?: CachedMongo };

async function getMongoDb(): Promise<import('mongodb').Db> {
  const uri = getMongoUri();
  if (!uri) {
    throw new Error('MongoDB URI is not configured.');
  }
  const { MongoClient } = await import('mongodb');
  if (!globalForMongo.__jcsMongoCache || globalForMongo.__jcsMongoCache.uri !== uri) {
    const client = new MongoClient(uri, {
      maxPoolSize: 5,
      serverSelectionTimeoutMS: 8000
    });
    globalForMongo.__jcsMongoCache = {
      uri,
      clientPromise: client.connect()
    };
  }
  const connected = await globalForMongo.__jcsMongoCache.clientPromise;
  const dbName = process.env.MONGODB_DB?.trim() || undefined;
  return connected.db(dbName);
}

/* ==========================================================================
   PRIVATE DOCUMENT STORAGE (MongoDB GridFS -> Vercel Blob -> Local Private)
   ========================================================================== */

function safeIdSegment(value: string, fallback: string): string {
  const cleaned = value.replace(/[^a-zA-Z0-9_-]/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);
  return cleaned || fallback;
}

function makePrivateBlobPathname(applicationId: string, docId: string, storedFileName: string): string {
  const safeApp = safeIdSegment(applicationId, 'app');
  const safeDoc = safeIdSegment(docId, 'doc');
  const safeFile = path.basename(storedFileName).replace(/[^a-zA-Z0-9._-]/g, '-').slice(0, 90) || 'file.bin';
  return `jcs-private/documents/${safeApp}/${safeDoc}-${safeFile}`;
}

function getLocalPrivateDir(applicationId: string): string {
  return path.join(
    process.cwd(),
    'server',
    'data',
    'private-documents',
    safeIdSegment(applicationId, 'app')
  );
}

export async function storeApplicationDocument(input: {
  applicationId: string;
  announcementId: string;
  studentName: string;
  requirementId: string;
  documentType: string;
  label: string;
  originalFileName: string;
  ext: string;
  mimeType: string;
  sizeBefore: number;
  sizeAfter: number;
  compressionRatio: number;
  compressionMethod: ApplicationDocumentMetadata['compressionMethod'];
  compressionSkipped?: string;
  buffer: Buffer;
}): Promise<ApplicationDocumentMetadata> {
  const docId = `doc-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const uploadDate = new Date().toISOString();
  const baseStem = path
    .basename(input.originalFileName, path.extname(input.originalFileName))
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .slice(0, 48) || 'document';
  const storedFileName = `${baseStem}.${input.ext}`;

  const baseMeta: Omit<ApplicationDocumentMetadata, 'pathname' | 'gridFsId' | 'storageBackend'> = {
    id: docId,
    applicationId: input.applicationId,
    announcementId: input.announcementId,
    studentName: input.studentName,
    requirementId: input.requirementId,
    documentType: input.documentType,
    label: input.label,
    originalFileName: input.originalFileName,
    storedFileName,
    mimeType: input.mimeType,
    sizeBefore: input.sizeBefore,
    sizeAfter: input.sizeAfter,
    compressionRatio: input.compressionRatio,
    compressionMethod: input.compressionMethod,
    ...(input.compressionSkipped ? { compressionSkipped: input.compressionSkipped } : {}),
    uploadDate,
    status: 'pending'
  };

  if (testAdapter?.store) {
    const stored = await testAdapter.store({
      docId,
      applicationId: input.applicationId,
      announcementId: input.announcementId,
      studentName: input.studentName,
      requirementId: input.requirementId,
      label: input.label,
      storedFileName,
      mimeType: input.mimeType,
      buffer: input.buffer,
      metadata: baseMeta
    });
    return {
      ...baseMeta,
      ...stored
    };
  }

  // 1. Primary when configured: MongoDB GridFS
  if (getMongoUri()) {
    try {
      const db = await getMongoDb();
      const { GridFSBucket } = await import('mongodb');
      const bucket = new GridFSBucket(db, { bucketName: 'applicationDocuments' });
      const uploadStream = bucket.openUploadStream(storedFileName, {
        metadata: {
          docId,
          contentType: input.mimeType,
          applicationId: input.applicationId,
          announcementId: input.announcementId,
          requirementId: input.requirementId,
          label: input.label,
          originalFileName: input.originalFileName,
          sizeBefore: input.sizeBefore,
          sizeAfter: input.sizeAfter,
          compressionMethod: input.compressionMethod,
          uploadDate
        }
      });

      await new Promise<void>((resolve, reject) => {
        uploadStream.on('error', reject);
        uploadStream.on('finish', () => resolve());
        uploadStream.end(input.buffer);
      });

      const gridFsId = String(uploadStream.id);
      await db.collection('application_documents').insertOne({
        ...baseMeta,
        gridFsId,
        storageBackend: 'mongodb'
      });

      return {
        ...baseMeta,
        storageBackend: 'mongodb',
        gridFsId
      };
    } catch (err) {
      console.error('[Document Storage] MongoDB GridFS upload error:', sanitizeErrorMessage(err));
      throw new Error('Failed to store document in MongoDB GridFS.');
    }
  }

  // 2. Vercel Blob private fallback
  if (hasBlobToken()) {
    const token = process.env.BLOB_READ_WRITE_TOKEN!.trim();
    const pathname = makePrivateBlobPathname(input.applicationId, docId, storedFileName);
    const sdk = await import('@vercel/blob');

    for (const access of ['private', 'public'] as const) {
      try {
        const res = await sdk.put(pathname, input.buffer, {
          access,
          addRandomSuffix: false,
          allowOverwrite: true,
          contentType: input.mimeType,
          cacheControlMaxAge: 0,
          token
        });
        return {
          ...baseMeta,
          storageBackend: 'blob',
          pathname: res.pathname || pathname
        };
      } catch (err) {
        if (access === 'private' && isAccessMismatchError(err)) {
          continue;
        }
        console.error('[Document Storage] Blob upload error:', sanitizeErrorMessage(err));
        throw new Error('Failed to store document in Blob storage.');
      }
    }
    throw new Error('Failed to store document in Blob storage.');
  }

  // 3. Local dev / offline fallback
  const memKey = `${input.applicationId}:${docId}`;
  memoryFallbackStore.set(memKey, { buffer: Buffer.from(input.buffer), mimeType: input.mimeType });
  const localDir = getLocalPrivateDir(input.applicationId);
  const localPathname = path.join(localDir, `${docId}-${storedFileName}`);

  if (!isServerlessEnv()) {
    try {
      fs.mkdirSync(localDir, { recursive: true });
      fs.writeFileSync(localPathname, input.buffer);
    } catch (err) {
      console.warn('[Document Storage] Local disk write warning:', sanitizeErrorMessage(err));
    }
  }

  return {
    ...baseMeta,
    storageBackend: 'local',
    pathname: `${safeIdSegment(input.applicationId, 'app')}/${docId}-${storedFileName}`
  };
}

export async function readApplicationDocument(
  doc: ApplicationDocumentMetadata
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  if (testAdapter?.read) {
    return await testAdapter.read(doc);
  }

  if (doc.storageBackend === 'mongodb' && doc.gridFsId) {
    const db = await getMongoDb();
    const { GridFSBucket, ObjectId } = await import('mongodb');
    const bucket = new GridFSBucket(db, { bucketName: 'applicationDocuments' });
    const objectId = new ObjectId(doc.gridFsId);
    const stream = bucket.openDownloadStream(objectId);
    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      stream.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
      stream.on('error', reject);
      stream.on('end', () => resolve());
    });
    return {
      buffer: Buffer.concat(chunks),
      mimeType: doc.mimeType
    };
  }

  if (doc.storageBackend === 'blob' && doc.pathname && hasBlobToken()) {
    const token = process.env.BLOB_READ_WRITE_TOKEN!.trim();
    const sdk = await import('@vercel/blob');
    for (const access of ['private', 'public'] as const) {
      try {
        const result = await sdk.get(doc.pathname, { access, useCache: false, token });
        if (result && result.statusCode === 200 && result.stream) {
          const buf = Buffer.from(await new Response(result.stream).arrayBuffer());
          return { buffer: buf, mimeType: doc.mimeType };
        }
        return null;
      } catch (err) {
        if (isNotFoundError(err)) return null;
        if (access === 'private' && isAccessMismatchError(err)) continue;
        console.error('[Document Storage] Blob read error:', sanitizeErrorMessage(err));
        return null;
      }
    }
    return null;
  }

  const memKey = `${doc.applicationId}:${doc.id}`;
  const memItem = memoryFallbackStore.get(memKey);
  if (memItem) {
    return memItem;
  }

  if (!isServerlessEnv()) {
    const baseDir = path.resolve(process.cwd(), 'server', 'data', 'private-documents');
    const candidate = doc.pathname
      ? path.resolve(baseDir, doc.pathname)
      : path.resolve(getLocalPrivateDir(doc.applicationId), `${doc.id}-${doc.storedFileName}`);
    if (candidate.startsWith(baseDir + path.sep) && fs.existsSync(candidate)) {
      return {
        buffer: fs.readFileSync(candidate),
        mimeType: doc.mimeType
      };
    }
  }

  return null;
}

export async function deleteApplicationDocuments(docs: ApplicationDocumentMetadata[] | undefined): Promise<void> {
  if (!Array.isArray(docs) || docs.length === 0) return;

  for (const doc of docs) {
    try {
      if (testAdapter?.remove) {
        await testAdapter.remove(doc);
        continue;
      }

      if (doc.storageBackend === 'mongodb' && doc.gridFsId && getMongoUri()) {
        const db = await getMongoDb();
        const { GridFSBucket, ObjectId } = await import('mongodb');
        const bucket = new GridFSBucket(db, { bucketName: 'applicationDocuments' });
        await bucket.delete(new ObjectId(doc.gridFsId)).catch(() => {});
        await db.collection('application_documents').deleteOne({ id: doc.id }).catch(() => {});
        continue;
      }

      if (doc.storageBackend === 'blob' && doc.pathname && hasBlobToken()) {
        const token = process.env.BLOB_READ_WRITE_TOKEN!.trim();
        const sdk = await import('@vercel/blob');
        await sdk.del(doc.pathname, { token }).catch(() => {});
        continue;
      }

      memoryFallbackStore.delete(`${doc.applicationId}:${doc.id}`);
      if (!isServerlessEnv() && doc.pathname) {
        const baseDir = path.resolve(process.cwd(), 'server', 'data', 'private-documents');
        const candidate = path.resolve(baseDir, doc.pathname);
        if (candidate.startsWith(baseDir + path.sep) && fs.existsSync(candidate)) {
          fs.unlinkSync(candidate);
        }
      }
    } catch (err) {
      console.warn('[Document Storage] Delete warning:', sanitizeErrorMessage(err));
    }
  }
}

/* ==========================================================================
   PER-IP RATE LIMITER FOR APPLICATION SUBMISSIONS
   ========================================================================== */

const APPLICATION_RATE_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const APPLICATION_RATE_MAX = 15;
const ipSubmissionLog = new Map<string, number[]>();

export function resetApplicationRateLimiter(): void {
  ipSubmissionLog.clear();
}

export function checkApplicationRateLimit(ipRaw: string): { allowed: boolean; retryAfterSec?: number } {
  const ip = (ipRaw || 'unknown').trim().slice(0, 80);
  const now = Date.now();
  const cutoff = now - APPLICATION_RATE_WINDOW_MS;

  if (ipSubmissionLog.size > 2000) {
    for (const [k, timestamps] of ipSubmissionLog.entries()) {
      const recent = timestamps.filter((t) => t > cutoff);
      if (recent.length === 0) ipSubmissionLog.delete(k);
      else ipSubmissionLog.set(k, recent);
    }
  }

  const timestamps = (ipSubmissionLog.get(ip) || []).filter((t) => t > cutoff);
  if (timestamps.length >= APPLICATION_RATE_MAX) {
    const oldest = timestamps[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + APPLICATION_RATE_WINDOW_MS - now) / 1000));
    ipSubmissionLog.set(ip, timestamps);
    return { allowed: false, retryAfterSec };
  }

  timestamps.push(now);
  ipSubmissionLog.set(ip, timestamps);
  return { allowed: true };
}
