import { Router } from 'express';
import type { Response } from 'express';
import crypto from 'node:crypto';
import { readCollection, writeCollection, uploadImageToBlob } from '../dataStore.js';
import { requireAdminAuth } from '../middleware/auth.middleware.js';
import type { AuthenticatedRequest } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../validation.js';
import {
  computeAnnouncementState,
  validateAnnouncementInput,
  validateBase64ImageUpload,
  validateApplicationStatus
} from '../announcementsValidation.js';
import type { Announcement, AnnouncementApplication } from '../../src/types.js';

const router = Router();
router.use(requireAdminAuth);

function setNoStore(res: Response) {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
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
   ADMIN ANNOUNCEMENT APPLICATIONS
   ========================================================================== */

router.get(
  '/announcement-applications',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    setNoStore(res);
    const raw = await readCollection<AnnouncementApplication[]>(
      'announcement-applications.json',
      []
    );
    const list = Array.isArray(raw) ? raw : [];

    const announcementId =
      typeof req.query.announcementId === 'string' ? req.query.announcementId.trim() : '';
    const statusFilter =
      typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : '';
    const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    const filtered = list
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

    return res.json({ success: true, data: filtered });
  })
);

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
      data: list[index]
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
    const filtered = list.filter((a) => String(a.id).trim() !== targetId);

    if (filtered.length === list.length) {
      return res.status(404).json({ success: false, message: 'Application not found.' });
    }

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

    return res.json({ success: true, message: 'Application deleted successfully.' });
  })
);

export default router;
