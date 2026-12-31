import { Router } from 'express';
import type { Request, Response } from 'express';
import crypto from 'node:crypto';
import { readCollection, writeCollection, uploadImageToBlob } from '../dataStore.js';
import { asyncHandler } from '../validation.js';
import {
  computeAnnouncementState,
  sortPublicAnnouncements,
  validateAnnouncementApplicationInput
} from '../announcementsValidation.js';
import type { Announcement, AnnouncementApplication } from '../../src/types.js';

const router = Router();
const MAX_APPLICATIONS = 1000;

function setNoStore(res: Response) {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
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

// POST /api/announcements/:id/apply — submit student application for an open announcement
router.post(
  '/announcements/:id/apply',
  asyncHandler(async (req: Request, res: Response) => {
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

    const existingApps = await readCollection<AnnouncementApplication[]>(
      'announcement-applications.json',
      []
    );
    const list = Array.isArray(existingApps) ? existingApps : [];

    const newApp: AnnouncementApplication = {
      id: `app-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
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
      status: 'new',
      createdAt: new Date().toISOString()
    };

    list.unshift(newApp);
    const saved = await writeCollection<AnnouncementApplication[]>(
      'announcement-applications.json',
      list.slice(0, MAX_APPLICATIONS)
    );
    if (!saved.ok) {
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
        createdAt: newApp.createdAt
      }
    });
  })
);

export default router;
