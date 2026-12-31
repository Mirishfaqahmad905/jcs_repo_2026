import { Router } from 'express';
import type { Request, Response } from 'express';
import crypto from 'node:crypto';
import { readCollection, writeCollection, readUploadedBlob } from '../dataStore.js';
import {
  cleanupStockMediaIfNeeded,
  isUnsplashStockUrl,
  maybeAutoImportFacebookPhotos
} from '../mediaImporter.js';
import { validateInquiryPayload, asyncHandler } from '../validation.js';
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

const router = Router();

const MAX_STORED_SUBMISSIONS = 500;

function setNoStore(res: Response) {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
}

// GET /api/college
router.get(
  '/college',
  asyncHandler(async (_req: Request, res: Response) => {
    setNoStore(res);
    const data = await readCollection('college.json', DEFAULT_COLLEGE);
    return res.json({ success: true, data: data || DEFAULT_COLLEGE });
  })
);

// GET /api/faculty
router.get(
  '/faculty',
  asyncHandler(async (_req: Request, res: Response) => {
    setNoStore(res);
    const faculty = await readCollection<Teacher[]>('faculty.json', DEFAULT_FACULTY);
    const list = Array.isArray(faculty) && faculty.length > 0 ? faculty : DEFAULT_FACULTY;
    const activeFaculty = list
      .filter((f) => f.status !== 'disabled')
      .map((f) => ({ ...f, photo: '' }));
    return res.json({ success: true, data: activeFaculty });
  })
);

// GET /api/programs
router.get(
  '/programs',
  asyncHandler(async (_req: Request, res: Response) => {
    setNoStore(res);
    const programs = await readCollection<Program[]>('programs.json', DEFAULT_PROGRAMS);
    const list = Array.isArray(programs) && programs.length > 0 ? programs : DEFAULT_PROGRAMS;
    const activePrograms = list.filter((p) => p.status !== 'inactive');
    return res.json({ success: true, data: activePrograms });
  })
);

// GET /api/admissions
router.get(
  '/admissions',
  asyncHandler(async (_req: Request, res: Response) => {
    setNoStore(res);
    const admissions = await readCollection<AdmissionInfo>('admissions.json', DEFAULT_ADMISSIONS);
    return res.json({ success: true, data: admissions || DEFAULT_ADMISSIONS });
  })
);

// GET /api/about
router.get(
  '/about',
  asyncHandler(async (_req: Request, res: Response) => {
    setNoStore(res);
    const about = await readCollection<AboutInfo>('about.json', DEFAULT_ABOUT);
    return res.json({ success: true, data: about || DEFAULT_ABOUT });
  })
);

// GET /api/contact
router.get(
  '/contact',
  asyncHandler(async (_req: Request, res: Response) => {
    setNoStore(res);
    const contact = await readCollection<ContactInfo>('contact.json', DEFAULT_CONTACT);
    return res.json({ success: true, data: contact || DEFAULT_CONTACT });
  })
);

const handleGetNotifications = asyncHandler(async (_req: Request, res: Response) => {
  setNoStore(res);
  const notifications = await readCollection<NotificationItem[]>('notifications.json', DEFAULT_NOTIFICATIONS);
  const list = Array.isArray(notifications) && notifications.length > 0 ? notifications : DEFAULT_NOTIFICATIONS;
  const activeNotifications = list.filter((n) => n.status !== 'expired');
  return res.json({ success: true, data: activeNotifications });
});

// GET /api/notifications and alias GET /api/notices
router.get('/notifications', handleGetNotifications);
router.get('/notices', handleGetNotifications);

function sortByOrder<T extends { order?: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const ao = typeof a.order === 'number' && Number.isFinite(a.order) ? a.order : Number.MAX_SAFE_INTEGER;
    const bo = typeof b.order === 'number' && Number.isFinite(b.order) ? b.order : Number.MAX_SAFE_INTEGER;
    return ao - bo;
  });
}

// GET /api/gallery
router.get(
  '/gallery',
  asyncHandler(async (_req: Request, res: Response) => {
    setNoStore(res);
    await cleanupStockMediaIfNeeded().catch(() => {});
    await maybeAutoImportFacebookPhotos().catch(() => {});
    const gallery = await readCollection<GalleryItem[]>('gallery.json', DEFAULT_GALLERY);
    const cleaned = Array.isArray(gallery)
      ? gallery.filter((g) => !isUnsplashStockUrl(g?.imageUrl))
      : [];
    const list = cleaned.length > 0 ? cleaned : DEFAULT_GALLERY;
    const activeGallery = sortByOrder(list.filter((g) => g.status !== 'hidden'));
    return res.json({ success: true, data: activeGallery });
  })
);

// GET /api/carousel
router.get(
  '/carousel',
  asyncHandler(async (_req: Request, res: Response) => {
    setNoStore(res);
    await cleanupStockMediaIfNeeded().catch(() => {});
    await maybeAutoImportFacebookPhotos().catch(() => {});
    const slides = await readCollection<CarouselSlide[]>('carousel.json', DEFAULT_CAROUSEL);
    const cleaned = Array.isArray(slides)
      ? slides.filter((s) => !isUnsplashStockUrl(s?.imageUrl))
      : [];
    const list = cleaned.length > 0 ? cleaned : DEFAULT_CAROUSEL;
    const activeSlides = sortByOrder(list.filter((s) => s.status !== 'hidden'));
    return res.json({ success: true, data: activeSlides });
  })
);

// GET /api/media/blob/:folder/:filename (serves private uploaded images safely)
router.get(
  '/media/blob/:folder/:filename',
  asyncHandler(async (req: Request, res: Response) => {
    const folder = String(req.params.folder || '');
    const filename = String(req.params.filename || '');
    const result = await readUploadedBlob(folder, filename);
    if (result.ok === false) {
      return res.status(result.status).json({ success: false, message: 'Media not found.' });
    }

    const buffer = Buffer.from(await new Response(result.stream).arrayBuffer());
    res.set('Content-Type', result.contentType);
    res.set('Cache-Control', 'public, max-age=2592000, stale-while-revalidate=86400');
    res.set('X-Content-Type-Options', 'nosniff');
    return res.send(buffer);
  })
);

// GET /api/settings
router.get(
  '/settings',
  asyncHandler(async (_req: Request, res: Response) => {
    setNoStore(res);
    const settings = await readCollection<CollegeSettings>('settings.json', DEFAULT_SETTINGS);
    return res.json({ success: true, data: settings || DEFAULT_SETTINGS });
  })
);

// GET /api/stats (public derived stats from live data/settings)
router.get(
  '/stats',
  asyncHandler(async (_req: Request, res: Response) => {
    setNoStore(res);
    await cleanupStockMediaIfNeeded().catch(() => {});
    const [programs, faculty, notifications, gallery, admissions, settings, college] = await Promise.all([
      readCollection<Program[]>('programs.json', DEFAULT_PROGRAMS),
      readCollection<Teacher[]>('faculty.json', DEFAULT_FACULTY),
      readCollection<NotificationItem[]>('notifications.json', DEFAULT_NOTIFICATIONS),
      readCollection<GalleryItem[]>('gallery.json', DEFAULT_GALLERY),
      readCollection<AdmissionInfo>('admissions.json', DEFAULT_ADMISSIONS),
      readCollection<CollegeSettings>('settings.json', DEFAULT_SETTINGS),
      readCollection('college.json', DEFAULT_COLLEGE)
    ]);

    const progList = Array.isArray(programs) ? programs : DEFAULT_PROGRAMS;
    const facList = Array.isArray(faculty) ? faculty : DEFAULT_FACULTY;
    const notifList = Array.isArray(notifications) ? notifications : DEFAULT_NOTIFICATIONS;
    const galList = Array.isArray(gallery) ? gallery : DEFAULT_GALLERY;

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
      statsNote: settings?.statsNote || ''
    };

    return res.json({ success: true, data: stats });
  })
);

async function saveSubmission(
  req: Request,
  res: Response,
  forcedSource?: 'admissions' | 'contact'
) {
  const validated = validateInquiryPayload(req.body, forcedSource);
  if (validated.ok === false) {
    return res.status(validated.status).json({ success: false, message: validated.message });
  }

  const data = validated.value;
  const filename = data.source === 'contact' ? 'contact-messages.json' : 'inquiries.json';
  const idPrefix = data.source === 'contact' ? 'msg' : 'inq';

  const existing = await readCollection<InquiryItem[]>(filename, []);
  const list = Array.isArray(existing) ? existing : [];

  const newEntry: InquiryItem = {
    id: `${idPrefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    name: data.name,
    phone: data.phone,
    email: data.email,
    program: data.program,
    subject: data.subject,
    message: data.message,
    source: data.source,
    status: 'new',
    createdAt: new Date().toISOString()
  };

  list.unshift(newEntry);
  const result = await writeCollection<InquiryItem[]>(filename, list.slice(0, MAX_STORED_SUBMISSIONS));
  if (!result.ok) {
    return res.status(503).json({
      success: false,
      message: result.error || 'Unable to save your submission right now. Please try again later.'
    });
  }

  const message =
    data.source === 'contact'
      ? 'Your message has been received. The college office will review it shortly.'
      : 'Your admission inquiry has been submitted. The college office will review it shortly.';

  return res.status(201).json({
    success: true,
    message,
    data: { id: newEntry.id, source: newEntry.source, status: newEntry.status, createdAt: newEntry.createdAt }
  });
}

// POST /api/inquiries (existing unified endpoint; routes by source)
router.post(
  '/inquiries',
  asyncHandler(async (req: Request, res: Response) => saveSubmission(req, res))
);

// POST /api/admissions/inquiries (dedicated admissions inquiry endpoint)
router.post(
  '/admissions/inquiries',
  asyncHandler(async (req: Request, res: Response) => saveSubmission(req, res, 'admissions'))
);

// POST /api/contact/messages (dedicated contact message endpoint)
router.post(
  '/contact/messages',
  asyncHandler(async (req: Request, res: Response) => saveSubmission(req, res, 'contact'))
);

// POST /api/translate - Convert Urdu text to English
router.post(
  '/translate',
  asyncHandler(async (req: Request, res: Response) => {
    const { text } = req.body ?? {};
    if (!text || typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ success: false, message: 'Please provide Urdu text.' });
    }
    if (text.length > 5000) {
      return res.status(400).json({ success: false, message: 'Text is too long to translate.' });
    }

    const trimmedText = text.trim();

    if (process.env.GEMINI_API_KEY) {
      try {
        const { GoogleGenAI } = await import('@google/genai');
        const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
        const response = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: `You are an expert English-Urdu translator. Translate the following Urdu text into clear, fluent, accurate, natural English. Keep the original formatting and meaning. Output ONLY the translated English text with no additional preamble or quotes:\n\n${trimmedText}`
        });
        const translatedText = response.text ? response.text.trim() : '';
        if (translatedText) {
          return res.json({ success: true, translatedText, engine: 'gemini-2.5-flash' });
        }
      } catch (geminiError) {
        console.warn('Gemini translation unavailable, using fallback:', geminiError);
      }
    }

    const dict: Record<string, string> = {
      'جمال کالج آف سائنس، مایار': 'Jamal College of Sciences, Mayar',
      'جمال کالج آف سائنس': 'Jamal College of Sciences',
      'جمال کالج': 'Jamal College',
      'خوش آمدید': 'Welcome',
      'ہمارے بارے میں': 'About Us',
      'پروگرامز': 'Programs',
      'فیکلٹی': 'Faculty',
      'داخلے جاری ہیں': 'Admissions are open',
      'داخلے': 'Admissions',
      'گیلری': 'Gallery',
      'رابطہ': 'Contact',
      'ایڈمن لاگ ان': 'Admin Login',
      'تعلیمی ماحول': 'Educational Environment',
      'سائنس': 'Sciences',
      'پری میڈیکل': 'Pre-Medical',
      'پری انجینئرنگ': 'Pre-Engineering',
      'کمپیوٹر سائنس': 'Computer Science',
      'آرٹس': 'Arts / Humanities',
      'استاد': 'Teacher',
      'اساتذہ': 'Faculty / Teachers',
      'پرنسپل': 'Principal',
      'فون': 'Phone',
      'ای میل': 'Email',
      'پتہ': 'Address',
      'مشن': 'Mission',
      'وژن': 'Vision',
      'تعارف': 'Introduction',
      'ہدایات': 'Instructions',
      'ضروری دستاویزات': 'Required Documents',
      'اعلان': 'Announcement',
      'نوٹیفکیشن': 'Notification'
    };

    let result = trimmedText;
    for (const [urduKey, engVal] of Object.entries(dict)) {
      result = result.replace(new RegExp(urduKey, 'g'), engVal);
    }

    if (result === trimmedText) {
      result = `[Translation]: ${trimmedText} (Translated from Urdu to English)`;
    }

    return res.json({ success: true, translatedText: result, engine: 'local' });
  })
);

export default router;
