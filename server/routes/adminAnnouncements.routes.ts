import { Router } from 'express';
import type { Request, Response } from 'express';
import crypto from 'node:crypto';
import { readCollection, writeCollection, uploadImageToBlob } from '../dataStore.js';
import { deleteApplicationDocuments, readApplicationDocument } from '../documentStorage.js';
import { requireAdminAuth } from '../middleware/auth.middleware.js';
import type { AuthenticatedRequest } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../validation.js';
import {
  computeAnnouncementState,
  validateAnnouncementInput,
  validateBase64ImageUpload,
  validateApplicationStatus,
  validateDocumentStatus
} from '../announcementsValidation.js';
import type {
  Announcement,
  AnnouncementApplication,
  ApplicationDocumentMetadata
} from '../../src/types.js';

const router = Router();
router.use(requireAdminAuth);

function setNoStore(res: Response) {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
}

function sanitizeApplicationForAdmin(app: AnnouncementApplication): AnnouncementApplication {
  if (!Array.isArray(app.documents)) return app;
  return {
    ...app,
    documents: app.documents.map((doc) => ({
      id: doc.id,
      applicationId: doc.applicationId,
      announcementId: doc.announcementId,
      studentName: doc.studentName,
      requirementId: doc.requirementId,
      documentType: doc.documentType,
      label: doc.label,
      originalFileName: doc.originalFileName,
      storedFileName: doc.storedFileName,
      storageBackend: doc.storageBackend,
      mimeType: doc.mimeType,
      sizeBefore: doc.sizeBefore,
      sizeAfter: doc.sizeAfter,
      compressionRatio: doc.compressionRatio,
      compressionMethod: doc.compressionMethod,
      ...(doc.compressionSkipped ? { compressionSkipped: doc.compressionSkipped } : {}),
      uploadDate: doc.uploadDate,
      status: doc.status
    }))
  };
}

function filterApplications(req: Request, list: AnnouncementApplication[]): AnnouncementApplication[] {
  const announcementId =
    typeof req.query.announcementId === 'string' ? req.query.announcementId.trim() : '';
  const statusFilter =
    typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : '';
  const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

  return list
    .filter((app) => {
      if (announcementId && app.announcementId !== announcementId) return false;
      if (statusFilter && app.status !== statusFilter) return false;
      if (search) {
        const hay = `${app.studentName} ${app.fatherName} ${app.phone} ${app.email || ''} ${app.previousSchool || ''} ${app.announcementTitle} ${app.program}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    })
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

function escapeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? '' : String(value);
  str = str.replace(/\r\n|\r|\n/g, ' ');
  if (/^[=+\-@\t]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

function buildApplicationsCsv(apps: AnnouncementApplication[]): string {
  const headers = [
    'Student Name',
    'Father Name',
    'Phone',
    'Email',
    'Program',
    'Announcement',
    'Status',
    'Documents Count',
    'Documents Status Summary',
    'Submitted Date'
  ];

  const rows = apps.map((app) => {
    const docs = Array.isArray(app.documents) ? app.documents : [];
    const docsSummary =
      docs.length === 0
        ? 'None'
        : docs.map((d) => `${d.label}: ${d.status}`).join(' | ');
    const submittedDate = app.createdAt ? app.createdAt.slice(0, 10) : '';

    return [
      app.studentName,
      app.fatherName,
      app.phone,
      app.email || '',
      app.program,
      app.announcementTitle,
      app.status,
      String(docs.length),
      docsSummary,
      submittedDate
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}

/* ==========================================================================
   ADMIN IMAGE UPLOAD (Vercel Blob jcs-uploads/announcements/<ts>-<name>)
   ========================================================================== */

router.post(
  '/uploads/announcement-image',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const validated = validateBase64ImageUpload(req.body, 4 * 1024 * 1024);
    if (validated.ok === false) {
      return res.status(validated.status).json({ success: false, message: validated.message });
    }

    const uploaded = await uploadImageToBlob(
      'announcements',
      validated.value.safeFilename,
      validated.value.buffer,
      validated.value.contentType
    );
    if (!uploaded.ok || !uploaded.url) {
      return res.status(uploaded.status || 503).json({
        success: false,
        message:
          uploaded.error ||
          'Image upload unavailable right now. Please paste an image URL instead.'
      });
    }

    return res.status(201).json({
      success: true,
      message: 'Image uploaded successfully.',
      data: {
        url: uploaded.url,
        pathname: uploaded.pathname,
        contentType: validated.value.contentType,
        size: validated.value.buffer.length
      }
    });
  })
);

/* ==========================================================================
   ADMIN ANNOUNCEMENTS CRUD
   ========================================================================== */

router.get(
  '/announcements',
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    setNoStore(res);
    const raw = await readCollection<Announcement[]>('announcements.json', []);
    const list = (Array.isArray(raw) ? raw : [])
      .sort((a, b) => {
        const orderDiff = (Number(a.order) || 0) - (Number(b.order) || 0);
        if (orderDiff !== 0) return orderDiff;
        return (b.createdAt || '').localeCompare(a.createdAt || '');
      })
      .map((a) => computeAnnouncementState(a));
    return res.json({ success: true, data: list });
  })
);

router.post(
  '/announcements',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const validated = validateAnnouncementInput(req.body);
    if (validated.ok === false) {
      return res.status(validated.status).json({ success: false, message: validated.message });
    }

    const raw = await readCollection<Announcement[]>('announcements.json', []);
    const list = Array.isArray(raw) ? raw : [];
    const now = new Date().toISOString();

    const newItem: Announcement = {
      id: makeId('ann'),
      ...validated.value,
      createdAt: now,
      updatedAt: now
    };

    list.unshift(newItem);
    const saved = await writeCollection<Announcement[]>('announcements.json', list);
    if (!saved.ok) {
      return res.status(503).json({
        success: false,
        message: saved.error || 'Failed to save announcement.'
      });
    }

    return res.status(201).json({
      success: true,
      message: 'Announcement created successfully.',
      data: computeAnnouncementState(newItem)
    });
  })
);

const handleUpdateAnnouncement = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const targetId = String(req.params.id).trim();
  const raw = await readCollection<Announcement[]>('announcements.json', []);
  const list = Array.isArray(raw) ? raw : [];
  const index = list.findIndex((a) => String(a.id).trim() === targetId);
  if (index === -1) {
    return res.status(404).json({ success: false, message: 'Announcement not found.' });
  }

  const validated = validateAnnouncementInput(req.body, list[index]);
  if (validated.ok === false) {
    return res.status(validated.status).json({ success: false, message: validated.message });
  }

  const updated: Announcement = {
    id: list[index].id,
    ...validated.value,
    createdAt: list[index].createdAt,
    updatedAt: new Date().toISOString()
  };

  list[index] = updated;
  const saved = await writeCollection<Announcement[]>('announcements.json', list);
  if (!saved.ok) {
    return res.status(503).json({
      success: false,
      message: saved.error || 'Failed to update announcement.'
    });
  }

  return res.json({
    success: true,
    message: 'Announcement updated successfully.',
    data: computeAnnouncementState(updated)
  });
});

router.put('/announcements/:id', handleUpdateAnnouncement);
router.patch('/announcements/:id', handleUpdateAnnouncement);

router.delete(
  '/announcements/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const targetId = String(req.params.id).trim();
    const raw = await readCollection<Announcement[]>('announcements.json', []);
    const list = Array.isArray(raw) ? raw : [];
    const filtered = list.filter((a) => String(a.id).trim() !== targetId);

    if (filtered.length === list.length) {
      return res.status(404).json({ success: false, message: 'Announcement not found.' });
    }

    const saved = await writeCollection<Announcement[]>('announcements.json', filtered);
    if (!saved.ok) {
      return res.status(503).json({
        success: false,
        message: saved.error || 'Failed to delete announcement.'
      });
    }

    return res.json({ success: true, message: 'Announcement deleted successfully.' });
  })
);

/* ==========================================================================
   ADMIN ANNOUNCEMENT APPLICATIONS + DOCUMENT PREVIEW / DOWNLOAD / CSV
   ========================================================================== */

router.get(
  '/announcement-applications/export.csv',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    setNoStore(res);
    const raw = await readCollection<AnnouncementApplication[]>(
      'announcement-applications.json',
      []
    );
    const list = Array.isArray(raw) ? raw : [];
    const filtered = filterApplications(req, list);
    const csv = buildApplicationsCsv(filtered);

    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', 'attachment; filename="jcs-applications-export.csv"');
    res.set('X-Content-Type-Options', 'nosniff');
    return res.send(csv);
  })
);

router.get(
  '/announcement-applications',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    setNoStore(res);
    const raw = await readCollection<AnnouncementApplication[]>(
      'announcement-applications.json',
      []
    );
    const list = Array.isArray(raw) ? raw : [];
    const filtered = filterApplications(req, list);

    if (String(req.query.format || '').trim().toLowerCase() === 'csv') {
      const csv = buildApplicationsCsv(filtered);
      res.set('Content-Type', 'text/csv; charset=utf-8');
      res.set('Content-Disposition', 'attachment; filename="jcs-applications-export.csv"');
      res.set('X-Content-Type-Options', 'nosniff');
      return res.send(csv);
    }

    return res.json({
      success: true,
      data: filtered.map(sanitizeApplicationForAdmin)
    });
  })
);

const handleServeApplicationDocument = (disposition: 'attachment' | 'inline') =>
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    setNoStore(res);
    const appId = String(req.params.id).trim();
    const docId = String(req.params.docId).trim();

    const raw = await readCollection<AnnouncementApplication[]>(
      'announcement-applications.json',
      []
    );
    const list = Array.isArray(raw) ? raw : [];
    const app = list.find((a) => String(a.id).trim() === appId);
    if (!app) {
      return res.status(404).json({ success: false, message: 'Application not found.' });
    }

    const docs = Array.isArray(app.documents) ? app.documents : [];
    const doc = docs.find((d: ApplicationDocumentMetadata) => String(d.id).trim() === docId);
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Document not found.' });
    }

    const fileData = await readApplicationDocument(doc);
    if (!fileData) {
      return res.status(404).json({ success: false, message: 'Stored document file not found.' });
    }

    const safeDownloadName = (doc.originalFileName || doc.storedFileName || 'document')
      .replace(/[\r\n"\\/]/g, '-');

    res.set('Content-Type', fileData.mimeType || doc.mimeType || 'application/octet-stream');
    res.set('Content-Disposition', `${disposition}; filename="${safeDownloadName}"`);
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Cache-Control', 'no-store, private');
    return res.send(fileData.buffer);
  });

router.get(
  '/applications/:id/documents/:docId/download',
  handleServeApplicationDocument('attachment')
);
router.get(
  '/applications/:id/documents/:docId/preview',
  handleServeApplicationDocument('inline')
);

const handleUpdateDocumentStatus = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const appId = String(req.params.id).trim();
    const docId = String(req.params.docId).trim();

    const validated = validateDocumentStatus(req.body);
    if (validated.ok === false) {
      return res.status(validated.status).json({ success: false, message: validated.message });
    }

    const raw = await readCollection<AnnouncementApplication[]>(
      'announcement-applications.json',
      []
    );
    const list = Array.isArray(raw) ? raw : [];
    const appIndex = list.findIndex((a) => String(a.id).trim() === appId);
    if (appIndex === -1) {
      return res.status(404).json({ success: false, message: 'Application not found.' });
    }

    const docs = Array.isArray(list[appIndex].documents) ? [...list[appIndex].documents!] : [];
    const docIndex = docs.findIndex((d) => String(d.id).trim() === docId);
    if (docIndex === -1) {
      return res.status(404).json({ success: false, message: 'Document not found.' });
    }

    docs[docIndex] = {
      ...docs[docIndex],
      status: validated.value
    };

    list[appIndex] = {
      ...list[appIndex],
      documents: docs,
      updatedAt: new Date().toISOString()
    };

    const saved = await writeCollection<AnnouncementApplication[]>(
      'announcement-applications.json',
      list
    );
    if (!saved.ok) {
      return res.status(503).json({
        success: false,
        message: saved.error || 'Failed to update document status.'
      });
    }

    return res.json({
      success: true,
      message: 'Document status updated.',
      data: sanitizeApplicationForAdmin(list[appIndex])
    });
  }
);

router.patch('/applications/:id/documents/:docId', handleUpdateDocumentStatus);
router.put('/applications/:id/documents/:docId', handleUpdateDocumentStatus);

const handleUpdateApplicationStatus = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const targetId = String(req.params.id).trim();
    const validated = validateApplicationStatus(req.body);
    if (validated.ok === false) {
      return res.status(validated.status).json({ success: false, message: validated.message });
    }

    const raw = await readCollection<AnnouncementApplication[]>(
      'announcement-applications.json',
      []
    );
    const list = Array.isArray(raw) ? raw : [];
    const index = list.findIndex((a) => String(a.id).trim() === targetId);
    if (index === -1) {
      return res.status(404).json({ success: false, message: 'Application not found.' });
    }

    list[index] = {
      ...list[index],
      status: validated.value,
      updatedAt: new Date().toISOString()
    };

    const saved = await writeCollection<AnnouncementApplication[]>(
      'announcement-applications.json',
      list
    );
    if (!saved.ok) {
      return res.status(503).json({
        success: false,
        message: saved.error || 'Failed to update application status.'
      });
    }

    return res.json({
      success: true,
      message: 'Application status updated.',
      data: sanitizeApplicationForAdmin(list[index])
    });
  }
);

router.patch('/announcement-applications/:id', handleUpdateApplicationStatus);
router.put('/announcement-applications/:id', handleUpdateApplicationStatus);

router.delete(
  '/announcement-applications/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const targetId = String(req.params.id).trim();
    const raw = await readCollection<AnnouncementApplication[]>(
      'announcement-applications.json',
      []
    );
    const list = Array.isArray(raw) ? raw : [];
    const target = list.find((a) => String(a.id).trim() === targetId);
    if (!target) {
      return res.status(404).json({ success: false, message: 'Application not found.' });
    }

    const filtered = list.filter((a) => String(a.id).trim() !== targetId);
    const saved = await writeCollection<AnnouncementApplication[]>(
      'announcement-applications.json',
      filtered
    );
    if (!saved.ok) {
      return res.status(503).json({
        success: false,
        message: saved.error || 'Failed to delete application.'
      });
    }

    if (Array.isArray(target.documents) && target.documents.length > 0) {
      await deleteApplicationDocuments(target.documents).catch(() => {});
    }

    return res.json({ success: true, message: 'Application and associated documents deleted successfully.' });
  })
);

export default router;
