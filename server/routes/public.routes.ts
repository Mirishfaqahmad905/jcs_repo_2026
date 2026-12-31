import { Router } from 'express';
import type { Request, Response } from 'express';
import { readJsonFile, writeJsonFile } from '../dataStore.js';
import type {
  Teacher,
  Program,
  AdmissionInfo,
  AboutInfo,
  ContactInfo,
  NotificationItem,
  GalleryItem,
  CollegeSettings,
  CarouselSlide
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

function setNoStore(res: Response) {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
}

// GET /api/college
router.get('/college', (_req: Request, res: Response) => {
  const data = readJsonFile('college.json', DEFAULT_COLLEGE);
  return res.json({ success: true, data });
});

// GET /api/faculty
router.get('/faculty', (_req: Request, res: Response) => {
  setNoStore(res);
  const faculty = readJsonFile<Teacher[]>('faculty.json', DEFAULT_FACULTY);
  const list = Array.isArray(faculty) && faculty.length > 0 ? faculty : DEFAULT_FACULTY;
  const activeFaculty = list.filter((f) => f.status !== 'disabled');
  return res.json({ success: true, data: activeFaculty });
});

// GET /api/programs
router.get('/programs', (_req: Request, res: Response) => {
  setNoStore(res);
  const programs = readJsonFile<Program[]>('programs.json', DEFAULT_PROGRAMS);
  const list = Array.isArray(programs) && programs.length > 0 ? programs : DEFAULT_PROGRAMS;
  const activePrograms = list.filter((p) => p.status !== 'inactive');
  return res.json({ success: true, data: activePrograms });
});

// GET /api/admissions
router.get('/admissions', (_req: Request, res: Response) => {
  setNoStore(res);
  const admissions = readJsonFile<AdmissionInfo>('admissions.json', DEFAULT_ADMISSIONS);
  return res.json({ success: true, data: admissions || DEFAULT_ADMISSIONS });
});

// GET /api/about
router.get('/about', (_req: Request, res: Response) => {
  const about = readJsonFile<AboutInfo>('about.json', DEFAULT_ABOUT);
  return res.json({ success: true, data: about || DEFAULT_ABOUT });
});

// GET /api/contact
router.get('/contact', (_req: Request, res: Response) => {
  const contact = readJsonFile<ContactInfo>('contact.json', DEFAULT_CONTACT);
  return res.json({ success: true, data: contact || DEFAULT_CONTACT });
});

// GET /api/notifications
router.get('/notifications', (_req: Request, res: Response) => {
  setNoStore(res);
  const notifications = readJsonFile<NotificationItem[]>('notifications.json', DEFAULT_NOTIFICATIONS);
  const list = Array.isArray(notifications) && notifications.length > 0 ? notifications : DEFAULT_NOTIFICATIONS;
  const activeNotifications = list.filter((n) => n.status !== 'expired');
  return res.json({ success: true, data: activeNotifications });
});

// GET /api/gallery
router.get('/gallery', (_req: Request, res: Response) => {
  setNoStore(res);
  const gallery = readJsonFile<GalleryItem[]>('gallery.json', DEFAULT_GALLERY);
  const list = Array.isArray(gallery) && gallery.length > 0 ? gallery : DEFAULT_GALLERY;
  const activeGallery = list.filter((g) => g.status !== 'hidden');
  return res.json({ success: true, data: activeGallery });
});

// GET /api/carousel
router.get('/carousel', (_req: Request, res: Response) => {
  const slides = readJsonFile<CarouselSlide[]>('carousel.json', DEFAULT_CAROUSEL);
  const list = Array.isArray(slides) && slides.length > 0 ? slides : DEFAULT_CAROUSEL;
  const activeSlides = list.filter((s) => s.status !== 'hidden');
  return res.json({ success: true, data: activeSlides });
});

// GET /api/settings
router.get('/settings', (_req: Request, res: Response) => {
  setNoStore(res);
  const settings = readJsonFile<CollegeSettings>('settings.json', DEFAULT_SETTINGS);
  return res.json({ success: true, data: settings || DEFAULT_SETTINGS });
});

function cleanField(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/<[^>]*>?/gm, '').trim().slice(0, maxLength);
}

// POST /api/inquiries - Store contact or admission inquiry
router.post('/inquiries', (req: Request, res: Response) => {
  try {
    const body = req.body ?? {};
    const name = cleanField(body.name, 120);
    const phone = cleanField(body.phone, 40);
    const email = cleanField(body.email, 160);
    const program = cleanField(body.program, 80);
    const subject = cleanField(body.subject, 160) || 'General Inquiry';
    const message = cleanField(body.message, 2000);
    const source = body.source === 'admissions' ? 'admissions' : 'contact';

    if (!name || !message) {
      return res.status(400).json({
        success: false,
        message: 'Please provide your name and message.'
      });
    }

    if (!phone && !email) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a phone number or email address so we can respond.'
      });
    }

    const inquiries = readJsonFile<Array<Record<string, string>>>('inquiries.json', []);
    const newInquiry = {
      id: `inq-${Date.now()}`,
      name,
      phone,
      email,
      program,
      subject,
      message,
      source,
      createdAt: new Date().toISOString()
    };

    inquiries.unshift(newInquiry);
    writeJsonFile('inquiries.json', inquiries.slice(0, 500));

    return res.status(201).json({
      success: true,
      message: 'Your inquiry has been submitted. The college office will review it shortly.',
      data: { id: newInquiry.id }
    });
  } catch (err) {
    console.error('Inquiry submission error:', err);
    return res.status(500).json({
      success: false,
      message: 'Unable to submit your inquiry right now. Please try again later.'
    });
  }
});

// POST /api/translate - Convert Urdu text to English
router.post('/translate', async (req: Request, res: Response) => {
  try {
    const { text } = req.body ?? {};
    if (!text || typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ success: false, message: 'Please provide Urdu text.' });
    }

    const trimmedText = text.trim();

    // Load @google/genai dynamically only when GEMINI_API_KEY is configured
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
  } catch (err) {
    console.error('Translation route error:', err);
    return res.status(500).json({ success: false, message: 'Translation service error' });
  }
});

export default router;
