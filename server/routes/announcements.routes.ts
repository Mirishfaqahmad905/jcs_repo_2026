import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import multer from 'multer';
import { readCollection, writeCollection, uploadImageToBlob } from '../dataStore.js';
import {
  checkApplicationRateLimit,
  compressDocumentBuffer,
  deleteApplicationDocuments,
  storeApplicationDocument
} from '../documentStorage.js';
import { asyncHandler } from '../validation.js';
import {
  computeAnnouncementState,
  sortPublicAnnouncements,
  validateAnnouncementApplicationInput,
  validateUploadedDocumentFile
} from '../announcementsValidation.js';
import type {
  Announcement,
  AnnouncementApplication,
  ApplicationDocumentMetadata,
  DocumentRequirement
} from '../../src/types.js';

const router = Router();
const MAX_APPLICATIONS = 1000;
const MAX_TOTAL_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB across all documents in a single submission

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    files: 20,
    fileSize: 10 * 1024 * 1024,
    fieldSize: 3 * 1024 * 1024
  }
}).any();

function parseOptionalMultipart(req: Request, res: Response, next: NextFunction): void {
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (!contentType.includes('multipart/form-data')) {
    next();
    return;
  }

  uploadMiddleware(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({
          success: false,
          message: 'One of the uploaded files exceeds the maximum 10 MB limit.'
        });
        return;
      }
      if (err.code === 'LIMIT_FILE_COUNT') {
        res.status(400).json({
          success: false,
          message: 'Too many files uploaded in a single application (max 20).'
        });
        return;
      }
      res.status(400).json({
        success: false,
        message: err.message || 'Invalid uploaded document payload.'
      });
      return;
    }
    res.status(400).json({
      success: false,
      message: 'Failed to parse multipart form upload.'
    });
  });
}

function setNoStore(res: Response) {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
}

function toPublicDocumentSummary(doc: ApplicationDocumentMetadata) {
  return {
    id: doc.id,
    requirementId: doc.requirementId,
    label: doc.label,
    originalFileName: doc.originalFileName,
    mimeType: doc.mimeType,
    sizeBefore: doc.sizeBefore,
    sizeAfter: doc.sizeAfter,
    compressionRatio: doc.compressionRatio,
    compressionMethod: doc.compressionMethod,
    ...(doc.compressionSkipped ? { compressionSkipped: doc.compressionSkipped } : {}),
    status: doc.status
  };
}

// GET /api/announcements — returns only visible announcements sorted by order then lastDate
router.get(
  '/announcements',
  asyncHandler(async (req: Request, res: Response) => {
    setNoStore(res);
    const raw = await readCollection<Announcement[]>('announcements.json', []);
    const all = Array.isArray(raw) ? raw : [];
    const visible = sortPublicAnnouncements(all.filter((a) => a.visible !== false)).map((a) =>
      computeAnnouncementState(a)
    );

    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : '';
    const typeFilter = typeof req.query.type === 'string' ? req.query.type.trim().toLowerCase() : '';
    const homepageOnly = req.query.homepage === 'true';

    const filtered = visible.filter((item) => {
      if (statusFilter === 'open' && !item.isOpen) return false;
      if (statusFilter === 'closed' && item.isOpen) return false;
      if ((typeFilter === 'admission' || typeFilter === 'scholarship') && item.type !== typeFilter) {
        return false;
      }
      if (homepageOnly && (!item.showOnHomepage || !item.isOpen)) return false;
      return true;
    });

    return res.json({ success: true, data: filtered });
  })
);

// GET /api/announcements/:id — returns one visible announcement
router.get(
  '/announcements/:id',
  asyncHandler(async (req: Request, res: Response) => {
    setNoStore(res);
    const targetId = String(req.params.id).trim();
    const raw = await readCollection<Announcement[]>('announcements.json', []);
    const all = Array.isArray(raw) ? raw : [];
    const found = all.find((a) => String(a.id).trim() === targetId && a.visible !== false);

    if (!found) {
      return res.status(404).json({ success: false, message: 'Announcement not found.' });
    }

    return res.json({ success: true, data: computeAnnouncementState(found) });
  })
);

// POST /api/announcements/:id/apply — submit student application + custom document uploads
router.post(
  '/announcements/:id/apply',
  parseOptionalMultipart,
  asyncHandler(async (req: Request, res: Response) => {
    const clientIp =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0]
        : '') ||
      req.ip ||
      'unknown';
    const rate = checkApplicationRateLimit(clientIp);
    if (!rate.allowed) {
      return res.status(429).json({
        success: false,
        message: `Too many application attempts. Please wait ${rate.retryAfterSec ?? 60} seconds before trying again.`
      });
    }

    const targetId = String(req.params.id).trim();
    const raw = await readCollection<Announcement[]>('announcements.json', []);
    const all = Array.isArray(raw) ? raw : [];
    const found = all.find((a) => String(a.id).trim() === targetId);

    if (!found) {
      return res.status(404).json({ success: false, message: 'Announcement not found.' });
    }

    const withState = computeAnnouncementState(found);
    if (!found.visible) {
      return res.status(400).json({
        success: false,
        message: 'This announcement is no longer accepting applications.'
      });
    }
    if (!withState.isOpen) {
      return res.status(400).json({
        success: false,
        message: 'Applications are closed for this announcement.'
      });
    }
    if (!found.useBuiltInForm) {
      return res.status(400).json({
        success: false,
        message: 'This announcement uses an external application link instead of the built-in form.'
      });
    }

    const validated = validateAnnouncementApplicationInput(req.body);
    if (validated.ok === false) {
      return res.status(validated.status).json({ success: false, message: validated.message });
    }

    const requirements: DocumentRequirement[] = withState.documentRequirements || [];
    const reqById = new Map<string, DocumentRequirement>();
    for (const r of requirements) {
      reqById.set(r.id, r);
    }

    const rawFiles = Array.isArray(req.files) ? (req.files as Express.Multer.File[]) : [];
    let totalUploadBytes = 0;
    for (const f of rawFiles) {
      totalUploadBytes += f.buffer ? f.buffer.length : f.size || 0;
    }
    if (totalUploadBytes > MAX_TOTAL_UPLOAD_BYTES) {
      return res.status(413).json({
        success: false,
        message: 'Total uploaded documents size exceeds the 25 MB request limit.'
      });
    }

    // Map uploaded files by requirementId
    const filesByReqId = new Map<string, Express.Multer.File>();
    for (const f of rawFiles) {
      const fieldKey = String(f.fieldname || '').replace(/^doc_/, '').trim();
      const matchedReq = reqById.get(fieldKey);
      if (!matchedReq) {
        return res.status(400).json({
          success: false,
          message: `Unexpected document field "${f.fieldname}".`
        });
      }
      filesByReqId.set(matchedReq.id, f);
    }

    // Enforce all required ('must') documents are present
    const missingRequired = requirements.filter((r) => r.required && !filesByReqId.has(r.id));
    if (missingRequired.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Please upload required document(s): ${missingRequired.map((m) => m.label).join(', ')}.`
      });
    }

    // Validate every uploaded file strictly (extension + MIME + magic bytes + size)
    const validatedDocs: Array<{
      requirement: DocumentRequirement;
      file: ReturnType<typeof validateUploadedDocumentFile> extends infer R
        ? R extends { ok: true; value: infer V }
          ? V
          : never
        : never;
    }> = [];

    for (const requirement of requirements) {
      const uploaded = filesByReqId.get(requirement.id);
      if (!uploaded) continue;
      const check = validateUploadedDocumentFile(uploaded, requirement);
      if (check.ok === false) {
        return res.status(check.status).json({ success: false, message: check.message });
      }
      validatedDocs.push({ requirement, file: check.value });
    }

    const data = validated.value;
    let studentPhotoUrl = data.studentPhotoUrl;

    if (data.studentPhotoUpload) {
      const uploadRes = await uploadImageToBlob(
        'applications',
        data.studentPhotoUpload.safeFilename,
        data.studentPhotoUpload.buffer,
        data.studentPhotoUpload.contentType
      );
      if (!uploadRes.ok || !uploadRes.url) {
        return res.status(uploadRes.status || 503).json({
          success: false,
          message: uploadRes.error || 'Could not upload student photo. You may submit without a photo.'
        });
      }
      studentPhotoUrl = uploadRes.url;
    }

    const applicationId = `app-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const storedDocuments: ApplicationDocumentMetadata[] = [];

    try {
      for (const item of validatedDocs) {
        const compressed = await compressDocumentBuffer({
          buffer: item.file.buffer,
          detectedKind: item.file.detectedKind,
          ext: item.file.ext,
          mimeType: item.file.mimeType
        });

        const storedMeta = await storeApplicationDocument({
          applicationId,
          announcementId: found.id,
          studentName: data.studentName,
          requirementId: item.requirement.id,
          documentType: item.requirement.id,
          label: item.requirement.label,
          originalFileName: item.file.safeOriginalFileName,
          ext: compressed.ext,
          mimeType: compressed.mimeType,
          sizeBefore: compressed.sizeBefore,
          sizeAfter: compressed.sizeAfter,
          compressionRatio: compressed.compressionRatio,
          compressionMethod: compressed.compressionMethod,
          compressionSkipped: compressed.compressionSkipped,
          buffer: compressed.buffer
        });

        storedDocuments.push(storedMeta);
      }
    } catch {
      await deleteApplicationDocuments(storedDocuments).catch(() => {});
      return res.status(503).json({
        success: false,
        message: 'Unable to store uploaded documents right now. Please try again shortly.'
      });
    }

    const existingApps = await readCollection<AnnouncementApplication[]>(
      'announcement-applications.json',
      []
    );
    const list = Array.isArray(existingApps) ? existingApps : [];

    const newApp: AnnouncementApplication = {
      id: applicationId,
      announcementId: found.id,
      announcementTitle: found.title,
      announcementType: found.type,
      studentName: data.studentName,
      fatherName: data.fatherName,
      phone: data.phone,
      email: data.email,
      program: data.program,
      previousSchool: data.previousSchool,
      marksPercentage: data.marksPercentage,
      message: data.message,
      studentPhotoUrl,
      documents: storedDocuments,
      status: 'new',
      createdAt: new Date().toISOString()
    };

    list.unshift(newApp);
    const saved = await writeCollection<AnnouncementApplication[]>(
      'announcement-applications.json',
      list.slice(0, MAX_APPLICATIONS)
    );
    if (!saved.ok) {
      await deleteApplicationDocuments(storedDocuments).catch(() => {});
      return res.status(503).json({
        success: false,
        message: saved.error || 'Unable to save your application right now. Please try again.'
      });
    }

    return res.status(201).json({
      success: true,
      message: 'Your application has been submitted successfully. The college office will review it soon.',
      data: {
        id: newApp.id,
        announcementId: newApp.announcementId,
        status: newApp.status,
        createdAt: newApp.createdAt,
        documents: storedDocuments.map(toPublicDocumentSummary)
      }
    });
  })
);

export default router;
