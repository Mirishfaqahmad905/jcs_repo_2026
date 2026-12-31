import { Router } from 'express';
import type { Response } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {
  readCollection,
  writeCollection,
  readJsonFile,
  isServerlessEnv,
  getStorageMode
} from '../dataStore.js';
import {
  DEFAULT_ADMIN,
  getEffectiveAdminUsername,
  getEffectiveJwtSecret,
  verifyAdminPassword,
  isEnvPasswordActive
} from '../defaultAdmin.js';
import type { AdminConfig } from '../defaultAdmin.js';
import { requireAdminAuth } from '../middleware/auth.middleware.js';
import type { AuthenticatedRequest } from '../middleware/auth.middleware.js';
import {
  cleanupStockMediaIfNeeded,
  importPhotosFromFacebook,
  importPhotoFromUrl,
  uploadGalleryPhotoBuffer,
  syncCarouselAndGalleryCollections
} from '../mediaImporter.js';
import {
  asyncHandler,
  cleanString,
  isPlainObject,
  isValidSafeUrl,
  sanitizePhoneNumber,
  validateTeacherInput,
  validateProgramInput,
  validateNotificationInput,
  validateGalleryInput,
  validateCarouselInput,
  validateAdmissionsInput,
  validateAboutInput,
  validateSettingsInput,
  validateInquiryStatus
} from '../validation.js';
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
  DEFAULT_CAROUSEL
} from '../../src/data/defaults.js';
import type {
  Teacher,
  Program,
  AdmissionInfo,
  AboutInfo,
  ContactInfo,
  NotificationItem,
  GalleryItem,
  CollegeSettings,
  CollegeStats,
  CarouselSlide,
  InquiryItem
} from '../../src/types.js';

const router = Router();

// Protect all admin routes (401 JSON when unauthenticated)
router.use(requireAdminAuth);

function setNoStore(res: Response) {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
}

/* ==========================================================================
   ADMIN STATS
   ========================================================================== */

router.get(
  '/stats',
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    setNoStore(res);
    const [programs, faculty, notifications, gallery, admissions, settings, college, inquiries, messages] =
      await Promise.all([
        readCollection<Program[]>('programs.json', DEFAULT_PROGRAMS),
        readCollection<Teacher[]>('faculty.json', DEFAULT_FACULTY),
        readCollection<NotificationItem[]>('notifications.json', DEFAULT_NOTIFICATIONS),
        readCollection<GalleryItem[]>('gallery.json', DEFAULT_GALLERY),
        readCollection<AdmissionInfo>('admissions.json', DEFAULT_ADMISSIONS),
        readCollection<CollegeSettings>('settings.json', DEFAULT_SETTINGS),
        readCollection('college.json', DEFAULT_COLLEGE),
        readCollection<InquiryItem[]>('inquiries.json', []),
        readCollection<InquiryItem[]>('contact-messages.json', [])
      ]);

    const progList = Array.isArray(programs) ? programs : [];
    const facList = Array.isArray(faculty) ? faculty : [];
    const notifList = Array.isArray(notifications) ? notifications : [];
    const galList = Array.isArray(gallery) ? gallery : [];
    const inqList = Array.isArray(inquiries) ? inquiries : [];
    const msgList = Array.isArray(messages) ? messages : [];

    const stats: CollegeStats = {
      collegeName: settings?.collegeName || DEFAULT_SETTINGS.collegeName,
      established: settings?.established || college?.established || DEFAULT_COLLEGE.established,
      programsCount: progList.length,
      activePrograms: progList.filter((p) => p.status !== 'inactive').length,
      facultyCount: facList.length,
      activeFaculty: facList.filter((f) => f.status !== 'disabled').length,
      noticesCount: notifList.length,
      activeNotices: notifList.filter((n) => n.status !== 'expired').length,
      galleryCount: galList.length,
      activeGallery: galList.filter((g) => g.status !== 'hidden').length,
      admissionsStatus: admissions?.status === 'closed' ? 'closed' : 'open',
      statsNote: settings?.statsNote || '',
      inquiriesCount: inqList.length,
      unreadInquiriesCount: inqList.filter((i) => !i.status || i.status === 'new').length,
      contactMessagesCount: msgList.length,
      unreadContactMessagesCount: msgList.filter((m) => !m.status || m.status === 'new').length,
      storageMode: getStorageMode()
    };

    return res.json({ success: true, data: stats });
  })
);

/* ==========================================================================
   ADMIN CHANGE PASSWORD
   ========================================================================== */

router.post(
  '/change-password',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    if (isEnvPasswordActive() || isServerlessEnv()) {
      return res.status(400).json({
        success: false,
        message: 'On Vercel production, update ADMIN_PASSWORD in Project Settings → Environment Variables and redeploy.'
      });
    }

    const { currentPassword, newPassword, confirmPassword } = req.body ?? {};
    if (
      typeof currentPassword !== 'string' ||
      typeof newPassword !== 'string' ||
      typeof confirmPassword !== 'string' ||
      !currentPassword ||
      !newPassword ||
      !confirmPassword
    ) {
      return res.status(400).json({ success: false, message: 'All password fields are required.' });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({ success: false, message: 'New password and confirmation do not match.' });
    }

    if (newPassword.length < 6 || newPassword.length > 128) {
      return res.status(400).json({ success: false, message: 'New password must be between 6 and 128 characters.' });
    }

    const stored = readJsonFile<AdminConfig>('admin.json', DEFAULT_ADMIN);
    const isCurrentMatch = await verifyAdminPassword(currentPassword, stored);
    if (!isCurrentMatch) {
      return res.status(400).json({ success: false, message: 'Current password is incorrect.' });
    }

    const username = getEffectiveAdminUsername(stored);
    const secret = getEffectiveJwtSecret(stored);
    const newHash = await bcrypt.hash(newPassword, 10);

    const saved = await writeCollection<AdminConfig>('admin.json', {
      username,
      passwordHash: newHash,
      jwtSecret: secret
    });
    if (!saved.ok) {
      return res.status(503).json({ success: false, message: saved.error || 'Failed to update password.' });
    }

    const newToken = jwt.sign({ username }, secret, { expiresIn: '24h' });
    return res.json({ success: true, message: 'Password updated successfully.', token: newToken });
  })
);

/* ==========================================================================
   FACULTY MANAGEMENT (photo always forced empty)
   ========================================================================== */

router.get(
  '/faculty',
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    setNoStore(res);
    const faculty = await readCollection<Teacher[]>('faculty.json', DEFAULT_FACULTY);
    const list = (Array.isArray(faculty) ? faculty : []).map((f) => ({ ...f, photo: '' }));
    return res.json({ success: true, data: list });
  })
);

router.post(
  '/faculty',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const validated = validateTeacherInput(req.body);
    if (validated.ok === false) {
      return res.status(validated.status).json({ success: false, message: validated.message });
    }

    const faculty = await readCollection<Teacher[]>('faculty.json', DEFAULT_FACULTY);
    const list = Array.isArray(faculty) ? faculty : [];
    const newTeacher: Teacher = { id: makeId('teacher'), ...validated.value, photo: '' };

    list.unshift(newTeacher);
    const saved = await writeCollection('faculty.json', list);
    if (!saved.ok) {
      return res.status(503).json({ success: false, message: saved.error || 'Failed to save faculty member.' });
    }

    return res.status(201).json({ success: true, message: 'Faculty member added successfully.', data: newTeacher });
  })
);

router.put(
  '/faculty/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const targetId = String(req.params.id).trim();
    const faculty = await readCollection<Teacher[]>('faculty.json', DEFAULT_FACULTY);
    const list = Array.isArray(faculty) ? faculty : [];
    const index = list.findIndex((t) => String(t.id).trim() === targetId);
    if (index === -1) {
      return res.status(404).json({ success: false, message: 'Faculty member not found.' });
    }

    const validated = validateTeacherInput(req.body, list[index]);
    if (validated.ok === false) {
      return res.status(validated.status).json({ success: false, message: validated.message });
    }

    list[index] = { id: list[index].id, ...validated.value, photo: '' };
    const saved = await writeCollection('faculty.json', list);
    if (!saved.ok) {
      return res.status(503).json({ success: false, message: saved.error || 'Failed to update faculty member.' });
    }

    return res.json({ success: true, message: 'Faculty member updated successfully.', data: list[index] });
  })
);

router.delete(
  '/faculty/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const targetId = String(req.params.id).trim();
    const faculty = await readCollection<Teacher[]>('faculty.json', DEFAULT_FACULTY);
    const list = Array.isArray(faculty) ? faculty : [];
    const filtered = list.filter((t) => String(t.id).trim() !== targetId);

    if (filtered.length === list.length) {
      return res.status(404).json({ success: false, message: 'Faculty member not found.' });
    }

    const saved = await writeCollection('faculty.json', filtered);
    if (!saved.ok) {
      return res.status(503).json({ success: false, message: saved.error || 'Failed to delete faculty member.' });
    }

    return res.json({ success: true, message: 'Faculty member deleted successfully.' });
  })
);

/* ==========================================================================
   PROGRAMS MANAGEMENT
   ========================================================================== */

router.get(
  '/programs',
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    setNoStore(res);
    const programs = await readCollection<Program[]>('programs.json', DEFAULT_PROGRAMS);
    return res.json({ success: true, data: Array.isArray(programs) ? programs : [] });
  })
);

router.post(
  '/programs',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const validated = validateProgramInput(req.body);
    if (validated.ok === false) {
      return res.status(validated.status).json({ success: false, message: validated.message });
    }

    const programs = await readCollection<Program[]>('programs.json', DEFAULT_PROGRAMS);
    const list = Array.isArray(programs) ? programs : [];
    const newProg: Program = { id: makeId('prog'), ...validated.value };

    list.push(newProg);
    const saved = await writeCollection('programs.json', list);
    if (!saved.ok) {
      return res.status(503).json({ success: false, message: saved.error || 'Failed to save program.' });
    }

    return res.status(201).json({ success: true, message: 'Program added successfully.', data: newProg });
  })
);

router.put(
  '/programs/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const targetId = String(req.params.id).trim();
    const programs = await readCollection<Program[]>('programs.json', DEFAULT_PROGRAMS);
    const list = Array.isArray(programs) ? programs : [];
    const index = list.findIndex((p) => String(p.id).trim() === targetId);
    if (index === -1) {
      return res.status(404).json({ success: false, message: 'Program not found.' });
    }

    const validated = validateProgramInput(req.body, list[index]);
    if (validated.ok === false) {
      return res.status(validated.status).json({ success: false, message: validated.message });
    }

    list[index] = { id: list[index].id, ...validated.value };
    const saved = await writeCollection('programs.json', list);
    if (!saved.ok) {
      return res.status(503).json({ success: false, message: saved.error || 'Failed to update program.' });
    }

    return res.json({ success: true, message: 'Program updated successfully.', data: list[index] });
  })
);

router.delete(
  '/programs/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const targetId = String(req.params.id).trim();
    const programs = await readCollection<Program[]>('programs.json', DEFAULT_PROGRAMS);
    const list = Array.isArray(programs) ? programs : [];
    const filtered = list.filter((p) => String(p.id).trim() !== targetId);

    if (filtered.length === list.length) {
      return res.status(404).json({ success: false, message: 'Program not found.' });
    }

    const saved = await writeCollection('programs.json', filtered);
    if (!saved.ok) {
      return res.status(503).json({ success: false, message: saved.error || 'Failed to delete program.' });
    }

    return res.json({ success: true, message: 'Program deleted successfully.' });
  })
);

/* ==========================================================================
   NOTIFICATIONS / NOTICES MANAGEMENT
   ========================================================================== */

const getNotifications = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
  setNoStore(res);
  const notifications = await readCollection<NotificationItem[]>('notifications.json', DEFAULT_NOTIFICATIONS);
  return res.json({ success: true, data: Array.isArray(notifications) ? notifications : [] });
});

const createNotification = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const validated = validateNotificationInput(req.body);
  if (validated.ok === false) {
    return res.status(validated.status).json({ success: false, message: validated.message });
  }

  const notifications = await readCollection<NotificationItem[]>('notifications.json', DEFAULT_NOTIFICATIONS);
  const list = Array.isArray(notifications) ? notifications : [];
  const newNotif: NotificationItem = { id: makeId('notif'), ...validated.value };

  list.unshift(newNotif);
  const saved = await writeCollection('notifications.json', list);
  if (!saved.ok) {
    return res.status(503).json({ success: false, message: saved.error || 'Failed to save notice.' });
  }

  return res.status(201).json({ success: true, message: 'Notice posted successfully.', data: newNotif });
});

const updateNotification = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const targetId = String(req.params.id).trim();
  const notifications = await readCollection<NotificationItem[]>('notifications.json', DEFAULT_NOTIFICATIONS);
  const list = Array.isArray(notifications) ? notifications : [];
  const index = list.findIndex((n) => String(n.id).trim() === targetId);
  if (index === -1) {
    return res.status(404).json({ success: false, message: 'Notice not found.' });
  }

  const validated = validateNotificationInput(req.body, list[index]);
  if (validated.ok === false) {
    return res.status(validated.status).json({ success: false, message: validated.message });
  }

  list[index] = { id: list[index].id, ...validated.value };
  const saved = await writeCollection('notifications.json', list);
  if (!saved.ok) {
    return res.status(503).json({ success: false, message: saved.error || 'Failed to update notice.' });
  }

  return res.json({ success: true, message: 'Notice updated successfully.', data: list[index] });
});

const deleteNotification = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const targetId = String(req.params.id).trim();
  const notifications = await readCollection<NotificationItem[]>('notifications.json', DEFAULT_NOTIFICATIONS);
  const list = Array.isArray(notifications) ? notifications : [];
  const filtered = list.filter((n) => String(n.id).trim() !== targetId);

  if (filtered.length === list.length) {
    return res.status(404).json({ success: false, message: 'Notice not found.' });
  }

  const saved = await writeCollection('notifications.json', filtered);
  if (!saved.ok) {
    return res.status(503).json({ success: false, message: saved.error || 'Failed to delete notice.' });
  }

  return res.json({ success: true, message: 'Notice deleted successfully.' });
});

router.get('/notifications', getNotifications);
router.post('/notifications', createNotification);
router.put('/notifications/:id', updateNotification);
router.delete('/notifications/:id', deleteNotification);

router.get('/notices', getNotifications);
router.post('/notices', createNotification);
router.put('/notices/:id', updateNotification);
router.delete('/notices/:id', deleteNotification);

/* ==========================================================================
   GALLERY MANAGEMENT
   ========================================================================== */

function sortGalleryByOrder(items: GalleryItem[]): GalleryItem[] {
  return [...items].sort((a, b) => {
    const ao = typeof a.order === 'number' && Number.isFinite(a.order) ? a.order : Number.MAX_SAFE_INTEGER;
    const bo = typeof b.order === 'number' && Number.isFinite(b.order) ? b.order : Number.MAX_SAFE_INTEGER;
    return ao - bo;
  });
}

router.get(
  '/gallery',
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    setNoStore(res);
    await cleanupStockMediaIfNeeded().catch(() => {});
    const { gallery } = await syncCarouselAndGalleryCollections();
    return res.json({ success: true, data: sortGalleryByOrder(gallery) });
  })
);

router.post(
  '/gallery/import-facebook',
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const result = await importPhotosFromFacebook({ force: true });
    return res.status(200).json({
      success: result.ok,
      blocked: result.blocked,
      found: result.found,
      imported: result.imported,
      skipped: result.skipped,
      discovered: result.discovered,
      total: result.total,
      errors: result.errors,
      message: result.message
    });
  })
);

router.post(
  '/gallery/import-url',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const body = isPlainObject(req.body) ? req.body : {};
    const result = await importPhotoFromUrl({
      url: body.url,
      title: body.title,
      description: body.description,
      category: body.category,
      addToCarousel: body.addToCarousel
    });
    return res.status(result.status).json({
      success: result.ok,
      message: result.message,
      ...(result.data ? { data: result.data } : {}),
      ...(result.slide ? { slide: result.slide } : {})
    });
  })
);

router.post(
  '/gallery/upload',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const body = isPlainObject(req.body) ? req.body : {};
    const result = await uploadGalleryPhotoBuffer({
      filename: body.filename,
      contentType: body.contentType,
      dataBase64: body.dataBase64,
      title: body.title,
      description: body.description,
      category: body.category,
      addToCarousel: body.addToCarousel
    });
    return res.status(result.status).json({
      success: result.ok,
      message: result.message,
      ...(result.data ? { data: result.data } : {}),
      ...(result.slide ? { slide: result.slide } : {})
    });
  })
);

router.put(
  '/gallery/reorder',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const orderedIds = isPlainObject(req.body) && Array.isArray(req.body.orderedIds)
      ? req.body.orderedIds.map((id) => String(id).trim()).filter(Boolean)
      : null;

    if (!orderedIds || orderedIds.length === 0) {
      return res.status(400).json({ success: false, message: 'orderedIds array is required.' });
    }

    const gallery = await readCollection<GalleryItem[]>('gallery.json', DEFAULT_GALLERY);
    const list = Array.isArray(gallery) ? gallery : [];
    const byId = new Map(list.map((item) => [String(item.id).trim(), item]));
    const reordered: GalleryItem[] = [];
    const seen = new Set<string>();

    for (const id of orderedIds) {
      const found = byId.get(id);
      if (found && !seen.has(id)) {
        reordered.push({ ...found, order: reordered.length + 1 });
        seen.add(id);
      }
    }

    for (const item of list) {
      const id = String(item.id).trim();
      if (!seen.has(id)) {
        reordered.push({ ...item, order: reordered.length + 1 });
      }
    }

    const saved = await writeCollection('gallery.json', reordered);
    if (!saved.ok) {
      return res.status(503).json({ success: false, message: saved.error || 'Failed to reorder gallery.' });
    }

    return res.json({ success: true, message: 'Gallery order saved.', data: reordered });
  })
);

router.post(
  '/gallery',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const validated = validateGalleryInput(req.body);
    if (validated.ok === false) {
      return res.status(validated.status).json({ success: false, message: validated.message });
    }

    const gallery = await readCollection<GalleryItem[]>('gallery.json', DEFAULT_GALLERY);
    const list = Array.isArray(gallery) ? gallery : [];
    const maxOrder = list.reduce((m, g) => (typeof g.order === 'number' && g.order > m ? g.order : m), 0);
    const newItem: GalleryItem = {
      id: makeId('gal'),
      ...validated.value,
      order: validated.value.order ?? maxOrder + 1
    };

    list.unshift(newItem);
    const saved = await writeCollection('gallery.json', list);
    if (!saved.ok) {
      return res.status(503).json({ success: false, message: saved.error || 'Failed to save gallery item.' });
    }

    return res.status(201).json({ success: true, message: 'Gallery item added successfully.', data: newItem });
  })
);

router.put(
  '/gallery/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const targetId = String(req.params.id).trim();
    const gallery = await readCollection<GalleryItem[]>('gallery.json', DEFAULT_GALLERY);
    const list = Array.isArray(gallery) ? gallery : [];
    const index = list.findIndex((g) => String(g.id).trim() === targetId);
    if (index === -1) {
      return res.status(404).json({ success: false, message: 'Gallery item not found.' });
    }

    const validated = validateGalleryInput(req.body, list[index]);
    if (validated.ok === false) {
      return res.status(validated.status).json({ success: false, message: validated.message });
    }

    list[index] = { id: list[index].id, ...validated.value };
    const saved = await writeCollection('gallery.json', list);
    if (!saved.ok) {
      return res.status(503).json({ success: false, message: saved.error || 'Failed to update gallery item.' });
    }

    if (list[index].addToCarousel === false) {
      try {
        const slides = await readCollection<CarouselSlide[]>('carousel.json', DEFAULT_CAROUSEL);
        if (Array.isArray(slides)) {
          const nextSlides = slides.filter((s) => {
            if (s.galleryId && String(s.galleryId).trim() === targetId) return false;
            if (list[index].facebookPhotoId && s.facebookPhotoId === list[index].facebookPhotoId) return false;
            return true;
          });
          if (nextSlides.length !== slides.length) {
            await writeCollection('carousel.json', nextSlides);
          }
        }
      } catch {
        // Non-fatal
      }
    }

    return res.json({ success: true, message: 'Gallery item updated successfully.', data: list[index] });
  })
);

router.delete(
  '/gallery/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const targetId = String(req.params.id).trim();
    const gallery = await readCollection<GalleryItem[]>('gallery.json', DEFAULT_GALLERY);
    const list = Array.isArray(gallery) ? gallery : [];
    const targetItem = list.find((g) => String(g.id).trim() === targetId);
    const filtered = list.filter((g) => String(g.id).trim() !== targetId);

    if (!targetItem || filtered.length === list.length) {
      return res.status(404).json({ success: false, message: 'Gallery item not found.' });
    }

    const saved = await writeCollection('gallery.json', filtered);
    if (!saved.ok) {
      return res.status(503).json({ success: false, message: saved.error || 'Failed to delete gallery item.' });
    }

    // Remove linked slide from carousel if present so deleted photos disappear everywhere
    try {
      const slides = await readCollection<CarouselSlide[]>('carousel.json', DEFAULT_CAROUSEL);
      if (Array.isArray(slides)) {
        const nextSlides = slides.filter((s) => {
          if (s.galleryId && String(s.galleryId).trim() === targetId) return false;
          if (targetItem.facebookPhotoId && s.facebookPhotoId === targetItem.facebookPhotoId) return false;
          return true;
        });
        if (nextSlides.length !== slides.length) {
          await writeCollection('carousel.json', nextSlides);
        }
      }
    } catch {
      // Non-fatal carousel cleanup
    }

    return res.json({ success: true, message: 'Gallery item deleted successfully.' });
  })
);

/* ==========================================================================
   ADMISSIONS MANAGEMENT
   ========================================================================== */

router.get(
  '/admissions',
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    setNoStore(res);
    const admissions = await readCollection<AdmissionInfo>('admissions.json', DEFAULT_ADMISSIONS);
    return res.json({ success: true, data: admissions || DEFAULT_ADMISSIONS });
  })
);

router.put(
  '/admissions',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const current = await readCollection<AdmissionInfo>('admissions.json', DEFAULT_ADMISSIONS);
    const validated = validateAdmissionsInput(req.body, current || DEFAULT_ADMISSIONS);
    if (validated.ok === false) {
      return res.status(validated.status).json({ success: false, message: validated.message });
    }

    const saved = await writeCollection('admissions.json', validated.value);
    if (!saved.ok) {
      return res.status(503).json({ success: false, message: saved.error || 'Failed to update admissions info.' });
    }

    return res.json({ success: true, message: 'Admissions info updated successfully.', data: validated.value });
  })
);

/* ==========================================================================
   ABOUT COLLEGE MANAGEMENT
   ========================================================================== */

router.get(
  '/about',
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    setNoStore(res);
    const about = await readCollection<AboutInfo>('about.json', DEFAULT_ABOUT);
    return res.json({ success: true, data: about || DEFAULT_ABOUT });
  })
);

router.put(
  '/about',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const current = await readCollection<AboutInfo>('about.json', DEFAULT_ABOUT);
    const validated = validateAboutInput(req.body, current || DEFAULT_ABOUT);
    if (validated.ok === false) {
      return res.status(validated.status).json({ success: false, message: validated.message });
    }

    const saved = await writeCollection('about.json', validated.value);
    if (!saved.ok) {
      return res.status(503).json({ success: false, message: saved.error || 'Failed to update about info.' });
    }

    return res.json({ success: true, message: 'About information updated successfully.', data: validated.value });
  })
);

/* ==========================================================================
   CONTACT MANAGEMENT
   ========================================================================== */

router.get(
  '/contact',
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    setNoStore(res);
    const contact = await readCollection<ContactInfo>('contact.json', DEFAULT_CONTACT);
    return res.json({ success: true, data: contact || DEFAULT_CONTACT });
  })
);

router.put(
  '/contact',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    if (!isPlainObject(req.body)) {
      return res.status(400).json({ success: false, message: 'Invalid contact payload.' });
    }

    const existing = await readCollection<ContactInfo>('contact.json', DEFAULT_CONTACT);
    const base = (existing || DEFAULT_CONTACT) as unknown as Record<string, any>;
    const body = req.body as Record<string, any>;

    const fbUrl = cleanString(body.socialMedia?.facebook?.url ?? base.socialMedia?.facebook?.url ?? '', 300);
    const igUrl = cleanString(body.socialMedia?.instagram?.url ?? base.socialMedia?.instagram?.url ?? '', 300);
    const ytUrl = cleanString(body.socialMedia?.youtube?.url ?? base.socialMedia?.youtube?.url ?? '', 300);
    const liUrl = cleanString(body.socialMedia?.linkedin?.url ?? base.socialMedia?.linkedin?.url ?? '', 300);
    const mapUrl = cleanString(body.map?.googleMapsUrl ?? base.map?.googleMapsUrl ?? '', 500);

    if (
      !isValidSafeUrl(fbUrl) ||
      !isValidSafeUrl(igUrl) ||
      !isValidSafeUrl(ytUrl) ||
      !isValidSafeUrl(liUrl) ||
      !isValidSafeUrl(mapUrl)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Social media and map URLs must be valid HTTP/HTTPS links.'
      });
    }

    const updatedContact: ContactInfo = {
      collegeName: cleanString(body.collegeName ?? base.collegeName ?? DEFAULT_CONTACT.collegeName, 160),
      email: {
        enabled: Boolean(body.email?.enabled ?? base.email?.enabled ?? true),
        address: cleanString(body.email?.address ?? base.email?.address ?? '', 160),
        displayText: cleanString(body.email?.displayText ?? base.email?.displayText ?? '', 160),
        defaultSubject: cleanString(body.email?.defaultSubject ?? base.email?.defaultSubject ?? '', 160),
        defaultMessage: cleanString(body.email?.defaultMessage ?? base.email?.defaultMessage ?? '', 500)
      },
      phone: {
        enabled: Boolean(body.phone?.enabled ?? base.phone?.enabled ?? true),
        number: sanitizePhoneNumber(body.phone?.number ?? base.phone?.number ?? ''),
        displayText: cleanString(body.phone?.displayText ?? base.phone?.displayText ?? '', 40)
      },
      whatsapp: {
        enabled: Boolean(body.whatsapp?.enabled ?? base.whatsapp?.enabled ?? true),
        number: sanitizePhoneNumber(body.whatsapp?.number ?? base.whatsapp?.number ?? ''),
        displayNumber: cleanString(body.whatsapp?.displayNumber ?? base.whatsapp?.displayNumber ?? '', 40),
        message: cleanString(body.whatsapp?.message ?? base.whatsapp?.message ?? '', 500)
      },
      floatingWhatsapp: {
        enabled: Boolean(body.floatingWhatsapp?.enabled ?? base.floatingWhatsapp?.enabled ?? true),
        buttonText: cleanString(
          body.floatingWhatsapp?.buttonText ?? base.floatingWhatsapp?.buttonText ?? 'Contact on WhatsApp',
          60
        ),
        number: sanitizePhoneNumber(
          body.floatingWhatsapp?.number ?? base.floatingWhatsapp?.number ?? body.whatsapp?.number ?? ''
        ),
        message: cleanString(body.floatingWhatsapp?.message ?? base.floatingWhatsapp?.message ?? '', 500),
        position: cleanString(body.floatingWhatsapp?.position ?? base.floatingWhatsapp?.position ?? 'bottom-right', 30)
      },
      address: {
        enabled: Boolean(body.address?.enabled ?? base.address?.enabled ?? true),
        text: cleanString(
          body.address?.text ?? (typeof body.address === 'string' ? body.address : base.address?.text) ?? '',
          400
        )
      },
      map: {
        enabled: Boolean(body.map?.enabled ?? base.map?.enabled ?? false),
        latitude: cleanString(body.map?.latitude ?? base.map?.latitude ?? '', 30),
        longitude: cleanString(body.map?.longitude ?? base.map?.longitude ?? '', 30),
        googleMapsUrl: mapUrl
      },
      socialMedia: {
        facebook: { enabled: Boolean(body.socialMedia?.facebook?.enabled ?? base.socialMedia?.facebook?.enabled ?? true), url: fbUrl },
        instagram: { enabled: Boolean(body.socialMedia?.instagram?.enabled ?? base.socialMedia?.instagram?.enabled ?? true), url: igUrl },
        youtube: { enabled: Boolean(body.socialMedia?.youtube?.enabled ?? base.socialMedia?.youtube?.enabled ?? false), url: ytUrl },
        linkedin: { enabled: Boolean(body.socialMedia?.linkedin?.enabled ?? base.socialMedia?.linkedin?.enabled ?? false), url: liUrl }
      },
      officeHours: cleanString(body.officeHours ?? base.officeHours ?? '', 200),
      admissionContact: cleanString(body.admissionContact ?? base.admissionContact ?? '', 120)
    };

    const saved = await writeCollection('contact.json', updatedContact);
    if (!saved.ok) {
      return res.status(503).json({ success: false, message: saved.error || 'Failed to update contact details.' });
    }

    return res.json({ success: true, message: 'Contact details updated successfully.', data: updatedContact });
  })
);

/* ==========================================================================
   SETTINGS MANAGEMENT (college info + popup + stats note)
   ========================================================================== */

router.get(
  '/settings',
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    setNoStore(res);
    const settings = await readCollection<CollegeSettings>('settings.json', DEFAULT_SETTINGS);
    return res.json({ success: true, data: settings || DEFAULT_SETTINGS });
  })
);

router.put(
  '/settings',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const current = await readCollection<CollegeSettings>('settings.json', DEFAULT_SETTINGS);
    const validated = validateSettingsInput(req.body, current || DEFAULT_SETTINGS);
    if (validated.ok === false) {
      return res.status(validated.status).json({ success: false, message: validated.message });
    }

    const saved = await writeCollection('settings.json', validated.value);
    if (!saved.ok) {
      return res.status(503).json({ success: false, message: saved.error || 'Failed to save settings.' });
    }

    return res.json({ success: true, message: 'Settings saved successfully!', data: validated.value });
  })
);

/* ==========================================================================
   CAROUSEL MANAGEMENT
   ========================================================================== */

router.get(
  '/carousel',
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    setNoStore(res);
    await cleanupStockMediaIfNeeded().catch(() => {});
    const { carousel } = await syncCarouselAndGalleryCollections();
    return res.json({ success: true, data: carousel });
  })
);

router.post(
  '/carousel',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const slides = await readCollection<CarouselSlide[]>('carousel.json', DEFAULT_CAROUSEL);
    const list = Array.isArray(slides) ? slides : [];
    const validated = validateCarouselInput(req.body, undefined, list.length + 1);
    if (validated.ok === false) {
      return res.status(validated.status).json({ success: false, message: validated.message });
    }

    const newSlide: CarouselSlide = { id: makeId('slide'), ...validated.value };
    list.unshift(newSlide);
    const saved = await writeCollection('carousel.json', list);
    if (!saved.ok) {
      return res.status(503).json({ success: false, message: saved.error || 'Failed to add slide.' });
    }

    return res.status(201).json({ success: true, message: 'Carousel slide added successfully!', data: newSlide });
  })
);

router.put(
  '/carousel/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const targetId = String(req.params.id).trim();
    const slides = await readCollection<CarouselSlide[]>('carousel.json', DEFAULT_CAROUSEL);
    const list = Array.isArray(slides) ? slides : [];
    const index = list.findIndex((s) => String(s.id).trim() === targetId);
    if (index === -1) {
      return res.status(404).json({ success: false, message: 'Slide not found.' });
    }

    const validated = validateCarouselInput(req.body, list[index], list[index].order);
    if (validated.ok === false) {
      return res.status(validated.status).json({ success: false, message: validated.message });
    }

    list[index] = { id: list[index].id, ...validated.value };
    const saved = await writeCollection('carousel.json', list);
    if (!saved.ok) {
      return res.status(503).json({ success: false, message: saved.error || 'Failed to update slide.' });
    }

    return res.json({ success: true, message: 'Slide updated successfully!', data: list[index] });
  })
);

router.delete(
  '/carousel/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const targetId = String(req.params.id).trim();
    const slides = await readCollection<CarouselSlide[]>('carousel.json', DEFAULT_CAROUSEL);
    const list = Array.isArray(slides) ? slides : [];
    const removedSlide = list.find((s) => String(s.id).trim() === targetId);
    const filtered = list.filter((s) => String(s.id).trim() !== targetId);

    if (!removedSlide || filtered.length === list.length) {
      return res.status(404).json({ success: false, message: 'Slide not found.' });
    }

    const saved = await writeCollection('carousel.json', filtered);
    if (!saved.ok) {
      return res.status(503).json({ success: false, message: saved.error || 'Failed to delete slide.' });
    }

    // Turn off addToCarousel on linked gallery item so sync won't re-append deleted slide
    try {
      const gallery = await readCollection<GalleryItem[]>('gallery.json', DEFAULT_GALLERY);
      if (Array.isArray(gallery)) {
        let changed = false;
        const nextGallery = gallery.map((g) => {
          const matchesId = removedSlide.galleryId && g.id === removedSlide.galleryId;
          const matchesFb = removedSlide.facebookPhotoId && g.facebookPhotoId === removedSlide.facebookPhotoId;
          const matchesUrl = removedSlide.imageUrl && g.imageUrl === removedSlide.imageUrl;
          if ((matchesId || matchesFb || matchesUrl) && g.addToCarousel !== false) {
            changed = true;
            return { ...g, addToCarousel: false };
          }
          return g;
        });
        if (changed) {
          await writeCollection('gallery.json', nextGallery);
        }
      }
    } catch {
      // Non-fatal
    }

    return res.json({ success: true, message: 'Slide deleted successfully.' });
  })
);

/* ==========================================================================
   ADMISSIONS INQUIRIES & CONTACT MESSAGES MANAGEMENT
   ========================================================================== */

function sortByNewest(items: InquiryItem[]): InquiryItem[] {
  return [...items].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

async function listCollectionByFile(filename: string): Promise<InquiryItem[]> {
  const data = await readCollection<InquiryItem[]>(filename, []);
  return sortByNewest(Array.isArray(data) ? data : []);
}

async function updateItemStatus(
  filename: string,
  targetId: string,
  body: unknown
): Promise<{ found: boolean; status: number; message: string; data?: InquiryItem }> {
  const validated = validateInquiryStatus(body);
  if (validated.ok === false) {
    return { found: true, status: validated.status, message: validated.message };
  }

  const items = await listCollectionByFile(filename);
  const index = items.findIndex((i) => String(i.id).trim() === targetId);
  if (index === -1) {
    return { found: false, status: 404, message: 'Submission not found.' };
  }

  items[index] = {
    ...items[index],
    status: validated.value,
    updatedAt: new Date().toISOString()
  };

  const saved = await writeCollection(filename, items);
  if (!saved.ok) {
    return { found: true, status: 503, message: saved.error || 'Failed to update status.' };
  }
  return { found: true, status: 200, message: 'Status updated successfully.', data: items[index] };
}

async function deleteItemFromFile(
  filename: string,
  targetId: string
): Promise<{ found: boolean; status: number; message: string }> {
  const items = await listCollectionByFile(filename);
  const filtered = items.filter((i) => String(i.id).trim() !== targetId);
  if (filtered.length === items.length) {
    return { found: false, status: 404, message: 'Submission not found.' };
  }
  const saved = await writeCollection(filename, filtered);
  if (!saved.ok) {
    return { found: true, status: 503, message: saved.error || 'Failed to delete submission.' };
  }
  return { found: true, status: 200, message: 'Submission deleted successfully.' };
}

// Combined list with optional ?source=admissions|contact filter
router.get(
  '/inquiries',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    setNoStore(res);
    const sourceFilter = typeof req.query.source === 'string' ? req.query.source : '';
    if (sourceFilter === 'admissions') {
      return res.json({ success: true, data: await listCollectionByFile('inquiries.json') });
    }
    if (sourceFilter === 'contact') {
      return res.json({ success: true, data: await listCollectionByFile('contact-messages.json') });
    }
    const [adm, msg] = await Promise.all([
      listCollectionByFile('inquiries.json'),
      listCollectionByFile('contact-messages.json')
    ]);
    return res.json({ success: true, data: sortByNewest([...adm, ...msg]) });
  })
);

const handleUpdateAnyInquiry = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const targetId = String(req.params.id).trim();
  for (const file of ['inquiries.json', 'contact-messages.json']) {
    const result = await updateItemStatus(file, targetId, req.body);
    if (result.found) {
      return res.status(result.status).json({
        success: result.status < 400,
        message: result.message,
        ...(result.data ? { data: result.data } : {})
      });
    }
  }
  return res.status(404).json({ success: false, message: 'Submission not found.' });
});

router.patch('/inquiries/:id', handleUpdateAnyInquiry);
router.put('/inquiries/:id', handleUpdateAnyInquiry);

router.delete(
  '/inquiries/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const targetId = String(req.params.id).trim();
    for (const file of ['inquiries.json', 'contact-messages.json']) {
      const result = await deleteItemFromFile(file, targetId);
      if (result.found) {
        return res.status(result.status).json({ success: result.status < 400, message: result.message });
      }
    }
    return res.status(404).json({ success: false, message: 'Submission not found.' });
  })
);

// Dedicated admissions inquiries routes
router.get(
  '/admissions-inquiries',
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    setNoStore(res);
    return res.json({ success: true, data: await listCollectionByFile('inquiries.json') });
  })
);

const handleUpdateAdmissionInquiry = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const result = await updateItemStatus('inquiries.json', String(req.params.id).trim(), req.body);
  return res.status(result.status).json({
    success: result.status < 400,
    message: result.message,
    ...(result.data ? { data: result.data } : {})
  });
});

router.patch('/admissions-inquiries/:id', handleUpdateAdmissionInquiry);
router.put('/admissions-inquiries/:id', handleUpdateAdmissionInquiry);

router.delete(
  '/admissions-inquiries/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const result = await deleteItemFromFile('inquiries.json', String(req.params.id).trim());
    return res.status(result.status).json({ success: result.status < 400, message: result.message });
  })
);

// Dedicated contact messages routes
router.get(
  '/contact-messages',
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    setNoStore(res);
    return res.json({ success: true, data: await listCollectionByFile('contact-messages.json') });
  })
);

const handleUpdateContactMessage = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const result = await updateItemStatus('contact-messages.json', String(req.params.id).trim(), req.body);
  return res.status(result.status).json({
    success: result.status < 400,
    message: result.message,
    ...(result.data ? { data: result.data } : {})
  });
});

router.patch('/contact-messages/:id', handleUpdateContactMessage);
router.put('/contact-messages/:id', handleUpdateContactMessage);

router.delete(
  '/contact-messages/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const result = await deleteItemFromFile('contact-messages.json', String(req.params.id).trim());
    return res.status(result.status).json({ success: result.status < 400, message: result.message });
  })
);

export default router;
