import { Router } from 'express';
import type { Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { readJsonFile, writeJsonFile } from '../dataStore.js';
import { DEFAULT_ADMIN } from '../defaultAdmin.js';
import type { AdminConfig } from '../defaultAdmin.js';
import { requireAdminAuth } from '../middleware/auth.middleware.js';
import type { AuthenticatedRequest } from '../middleware/auth.middleware.js';
import type { Teacher, Program, AdmissionInfo, AboutInfo, ContactInfo, NotificationItem, GalleryItem, CollegeSettings, CarouselSlide } from '../../src/types.js';

const router = Router();

// Protect all admin routes
router.use(requireAdminAuth);

/* ==========================================================================
   ADMIN CHANGE PASSWORD
   ========================================================================== */

// POST /api/admin/change-password
router.post('/change-password', async (req: AuthenticatedRequest, res: Response) => {
  const { currentPassword, newPassword, confirmPassword } = req.body ?? {};

  if (!currentPassword || !newPassword || !confirmPassword) {
    return res.status(400).json({ success: false, message: 'تمام فیلڈز پر کرنا لازمی ہے۔ (All password fields required)' });
  }

  if (newPassword !== confirmPassword) {
    return res.status(400).json({ success: false, message: 'نیا پاس ورڈ اور ہدف پاس ورڈ یکساں نہیں ہیں۔ (Passwords do not match)' });
  }

  if (newPassword.length < 4) {
    return res.status(400).json({ success: false, message: 'نیا پاس ورڈ کم از کم 4 حروف پر مشتمل ہونا چاہیے۔ (Minimum 4 characters required)' });
  }

  const adminData = readJsonFile<AdminConfig>('admin.json', DEFAULT_ADMIN);
  const passwordHash = process.env.ADMIN_PASSWORD_HASH || adminData?.passwordHash || DEFAULT_ADMIN.passwordHash;
  const secret = process.env.JWT_SECRET || adminData?.jwtSecret || DEFAULT_ADMIN.jwtSecret;
  if (!secret || !passwordHash) {
    return res.status(500).json({ success: false, message: 'Authentication configuration is unavailable.' });
  }

  // Verify current password
  const isCurrentMatch = await bcrypt.compare(currentPassword, passwordHash);
  if (!isCurrentMatch) {
    return res.status(400).json({ success: false, message: 'Current password is incorrect.' });
  }

  // Hash new password
  const newHash = await bcrypt.hash(newPassword, 10);

  const updatedAdminData: AdminConfig = {
    username: adminData?.username || DEFAULT_ADMIN.username,
    passwordHash: newHash,
    jwtSecret: secret
  };

  const saved = writeJsonFile('admin.json', updatedAdminData);

  if (!saved) {
    return res.status(500).json({ success: false, message: 'Failed to update password.' });
  }

  // Issue updated JWT token
  const newToken = jwt.sign(
    { username: adminData.username },
    secret,
    { expiresIn: '24h' }
  );

  return res.json({
    success: true,
    message: 'Password updated successfully.',
    token: newToken
  });
});

/* ==========================================================================
   FACULTY MANAGEMENT
   ========================================================================== */

// GET /api/admin/faculty
router.get('/faculty', (_req: AuthenticatedRequest, res: Response) => {
  const faculty = readJsonFile<Teacher[]>('faculty.json', []);
  return res.json({ success: true, data: faculty });
});

// POST /api/admin/faculty
router.post('/faculty', (req: AuthenticatedRequest, res: Response) => {
  const { name, subject, designation, qualification, experience, age, address, biography, photo, status } = req.body ?? {};

  if (typeof name !== 'string' || typeof subject !== 'string' || !name.trim() || !subject.trim()) {
    return res.status(400).json({ success: false, message: 'Name and subject are required.' });
  }

  const faculty = readJsonFile<Teacher[]>('faculty.json', []);
  const newTeacher: Teacher = {
    id: `teacher-${Date.now()}`,
    name: sanitizeText(name),
    photo: typeof photo === 'string' ? photo.trim() : '',
    subject: sanitizeText(subject),
    designation: typeof designation === 'string' && designation.trim() ? sanitizeText(designation) : 'Faculty Member',
    qualification: typeof qualification === 'string' ? sanitizeText(qualification) : '',
    experience: typeof experience === 'string' ? sanitizeText(experience) : '',
    age: age !== undefined && age !== null ? sanitizeText(String(age)) : '',
    address: typeof address === 'string' ? sanitizeText(address) : '',
    biography: typeof biography === 'string' ? sanitizeText(biography) : '',
    status: status === 'disabled' ? 'disabled' : 'active'
  };

  faculty.unshift(newTeacher);
  const saved = writeJsonFile('faculty.json', faculty);

  if (!saved) {
    return res.status(500).json({ success: false, message: 'Failed to save faculty member.' });
  }

  return res.json({ success: true, message: 'Faculty member added successfully.', data: newTeacher });
});

// PUT /api/admin/faculty/:id
router.put('/faculty/:id', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const faculty = readJsonFile<Teacher[]>('faculty.json', []);
  const index = faculty.findIndex(t => t.id === id);

  if (index === -1) {
    return res.status(404).json({ success: false, message: 'Faculty member not found.' });
  }

  const current = faculty[index];
  const body = req.body ?? {};
  const updatedTeacher: Teacher = {
    ...current,
    name: typeof body.name === 'string' ? sanitizeText(body.name) : current.name,
    photo: typeof body.photo === 'string' ? body.photo.trim() : current.photo,
    subject: typeof body.subject === 'string' ? sanitizeText(body.subject) : current.subject,
    designation: typeof body.designation === 'string' ? sanitizeText(body.designation) : current.designation,
    qualification: typeof body.qualification === 'string' ? sanitizeText(body.qualification) : current.qualification,
    experience: typeof body.experience === 'string' ? sanitizeText(body.experience) : current.experience,
    age: body.age !== undefined ? sanitizeText(String(body.age)) : current.age,
    address: typeof body.address === 'string' ? sanitizeText(body.address) : current.address,
    biography: typeof body.biography === 'string' ? sanitizeText(body.biography) : current.biography,
    status: body.status === 'disabled' ? 'disabled' : 'active'
  };

  faculty[index] = updatedTeacher;
  const saved = writeJsonFile('faculty.json', faculty);

  if (!saved) {
    return res.status(500).json({ success: false, message: 'Failed to update faculty member.' });
  }

  return res.json({ success: true, message: 'Faculty member updated successfully.', data: updatedTeacher });
});

// DELETE /api/admin/faculty/:id
router.delete('/faculty/:id', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const targetId = String(id).trim();
  const faculty = readJsonFile<Teacher[]>('faculty.json', []);
  const filtered = faculty.filter(t => String(t.id).trim() !== targetId);

  if (filtered.length === faculty.length) {
    return res.status(404).json({ success: false, message: 'Faculty member not found.' });
  }

  const saved = writeJsonFile('faculty.json', filtered);
  if (!saved) {
    return res.status(500).json({ success: false, message: 'Failed to delete faculty member.' });
  }

  return res.json({ success: true, message: 'Faculty member deleted successfully.' });
});


/* ==========================================================================
   PROGRAMS MANAGEMENT
   ========================================================================== */

// GET /api/admin/programs
router.get('/programs', (_req: AuthenticatedRequest, res: Response) => {
  const programs = readJsonFile<Program[]>('programs.json', []);
  return res.json({ success: true, data: programs });
});

// POST /api/admin/programs
router.post('/programs', (req: AuthenticatedRequest, res: Response) => {
  const { name, description, eligibility, duration, status, subjects, whoIsItFor } = req.body ?? {};

  if (typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ success: false, message: 'Program name is required.' });
  }

  const normalizedSubjects = Array.isArray(subjects)
    ? subjects.map(s => sanitizeText(s)).filter(Boolean)
    : typeof subjects === 'string'
      ? subjects.split(',').map(s => sanitizeText(s)).filter(Boolean)
      : [];

  const programs = readJsonFile<Program[]>('programs.json', []);
  const newProg: Program = {
    id: `prog-${Date.now()}`,
    name: sanitizeText(name),
    description: typeof description === 'string' ? sanitizeText(description) : '',
    subjects: normalizedSubjects,
    whoIsItFor: typeof whoIsItFor === 'string' ? sanitizeText(whoIsItFor) : '',
    eligibility: typeof eligibility === 'string' ? sanitizeText(eligibility) : 'Matriculation (SSC)',
    duration: typeof duration === 'string' ? sanitizeText(duration) : '2 Years',
    status: status === 'inactive' ? 'inactive' : 'active'
  };

  programs.push(newProg);
  writeJsonFile('programs.json', programs);

  return res.json({ success: true, message: 'Program added successfully.', data: newProg });
});

// PUT /api/admin/programs/:id
router.put('/programs/:id', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const programs = readJsonFile<Program[]>('programs.json', []);
  const index = programs.findIndex(p => p.id === id);

  if (index === -1) {
    return res.status(404).json({ success: false, message: 'Program not found.' });
  }

  const body = req.body ?? {};
  const normalizedSubjects = Array.isArray(body.subjects)
    ? body.subjects.map((s: unknown) => sanitizeText(s)).filter(Boolean)
    : typeof body.subjects === 'string'
      ? body.subjects.split(',').map((s: string) => sanitizeText(s)).filter(Boolean)
      : programs[index].subjects;

  programs[index] = {
    ...programs[index],
    name: typeof body.name === 'string' ? sanitizeText(body.name) : programs[index].name,
    description: typeof body.description === 'string' ? sanitizeText(body.description) : programs[index].description,
    subjects: normalizedSubjects,
    whoIsItFor: typeof body.whoIsItFor === 'string' ? sanitizeText(body.whoIsItFor) : programs[index].whoIsItFor,
    eligibility: typeof body.eligibility === 'string' ? sanitizeText(body.eligibility) : programs[index].eligibility,
    duration: typeof body.duration === 'string' ? sanitizeText(body.duration) : programs[index].duration,
    status: body.status === 'inactive' ? 'inactive' : 'active'
  };

  writeJsonFile('programs.json', programs);
  return res.json({ success: true, message: 'Program updated successfully.', data: programs[index] });
});

// DELETE /api/admin/programs/:id
router.delete('/programs/:id', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const targetId = String(id).trim();
  const programs = readJsonFile<Program[]>('programs.json', []);
  const filtered = programs.filter(p => String(p.id).trim() !== targetId);

  if (filtered.length === programs.length) {
    return res.status(404).json({ success: false, message: 'Program not found.' });
  }

  const saved = writeJsonFile('programs.json', filtered);
  if (!saved) {
    return res.status(500).json({ success: false, message: 'Failed to delete program.' });
  }

  return res.json({ success: true, message: 'Program deleted successfully.' });
});


/* ==========================================================================
   ADMISSIONS MANAGEMENT
   ========================================================================== */

// GET /api/admin/admissions
router.get('/admissions', (_req: AuthenticatedRequest, res: Response) => {
  const admissions = readJsonFile<AdmissionInfo>('admissions.json', {
    status: 'open',
    announcement: '',
    availablePrograms: [],
    instructions: '',
    requiredDocuments: [],
    importantDates: [],
    eligibilityInfo: '',
    contactPhone: '',
    contactEmail: ''
  });
  return res.json({ success: true, data: admissions });
});

// PUT /api/admin/admissions
router.put('/admissions', (req: AuthenticatedRequest, res: Response) => {
  const updatedData: AdmissionInfo = {
    status: req.body.status === 'closed' ? 'closed' : 'open',
    announcement: req.body.announcement !== undefined ? req.body.announcement : '',
    availablePrograms: Array.isArray(req.body.availablePrograms) ? req.body.availablePrograms : [],
    instructions: req.body.instructions !== undefined ? req.body.instructions : '',
    requiredDocuments: Array.isArray(req.body.requiredDocuments) ? req.body.requiredDocuments : [],
    importantDates: Array.isArray(req.body.importantDates) ? req.body.importantDates : [],
    eligibilityInfo: req.body.eligibilityInfo !== undefined ? req.body.eligibilityInfo : '',
    contactPhone: req.body.contactPhone !== undefined ? req.body.contactPhone : '',
    contactEmail: req.body.contactEmail !== undefined ? req.body.contactEmail : ''
  };

  writeJsonFile('admissions.json', updatedData);
  return res.json({ success: true, message: 'داخلہ معلوماتی سیکشن اپڈیٹ ہو گیا۔ (Admissions info updated)', data: updatedData });
});


/* ==========================================================================
   ABOUT COLLEGE MANAGEMENT
   ========================================================================== */

// GET /api/admin/about
router.get('/about', (_req: AuthenticatedRequest, res: Response) => {
  const about = readJsonFile<AboutInfo>('about.json', {
    collegeName: 'Jamal College of Sciences, Mayar',
    introduction: '',
    mission: '',
    vision: '',
    history: '',
    educationalEnvironment: '',
    teachingPhilosophy: ''
  });
  return res.json({ success: true, data: about });
});

// PUT /api/admin/about
router.put('/about', (req: AuthenticatedRequest, res: Response) => {
  const updatedAbout: AboutInfo = {
    collegeName: req.body.collegeName || 'Jamal College of Sciences, Mayar',
    introduction: req.body.introduction || '',
    mission: req.body.mission || '',
    vision: req.body.vision || '',
    history: req.body.history || '',
    educationalEnvironment: req.body.educationalEnvironment || '',
    teachingPhilosophy: req.body.teachingPhilosophy || ''
  };

  writeJsonFile('about.json', updatedAbout);
  return res.json({ success: true, message: 'کالج کی معلومات کامیابی سے اپڈیٹ کر دی گئیں۔ (About page updated)', data: updatedAbout });
});


/* ==========================================================================
   CONTACT MANAGEMENT
   ========================================================================== */

// GET /api/admin/contact
router.get('/contact', (_req: AuthenticatedRequest, res: Response) => {
  const contact = readJsonFile('contact.json', {});
  return res.json({ success: true, data: contact });
});

// Helper function to sanitize text input
function sanitizeText(str: any): string {
  if (typeof str !== 'string') return '';
  return str.replace(/<[^>]*>?/gm, '').trim();
}

// Helper function to validate safe HTTP/HTTPS URL
function isValidUrl(urlStr: string): boolean {
  if (!urlStr) return true; // empty is allowed
  try {
    const parsed = new URL(urlStr);
    return ['http:', 'https:'].includes(parsed.protocol);
  } catch {
    return false;
  }
}

// Helper function to normalize & sanitize phone/WhatsApp numbers (allow digits and +)
function sanitizePhoneNumber(num: any): string {
  if (typeof num !== 'string') return '';
  // strip HTML/JS tags, script words and dangerous protocols
  const clean = num.replace(/javascript:|data:|vbscript:/gi, '').replace(/[^\d+]/g, '');
  return clean;
}

// PUT /api/admin/contact
router.put('/contact', (req: AuthenticatedRequest, res: Response) => {
  const existingContact = readJsonFile('contact.json', {}) as Record<string, any>;

  const body = req.body || {};

  // Validate URLs if provided
  const fbUrl = sanitizeText(body.socialMedia?.facebook?.url ?? existingContact.socialMedia?.facebook?.url ?? '');
  const igUrl = sanitizeText(body.socialMedia?.instagram?.url ?? existingContact.socialMedia?.instagram?.url ?? '');
  const ytUrl = sanitizeText(body.socialMedia?.youtube?.url ?? existingContact.socialMedia?.youtube?.url ?? '');
  const liUrl = sanitizeText(body.socialMedia?.linkedin?.url ?? existingContact.socialMedia?.linkedin?.url ?? '');
  const mapUrl = sanitizeText(body.map?.googleMapsUrl ?? existingContact.map?.googleMapsUrl ?? '');

  if (!isValidUrl(fbUrl) || !isValidUrl(igUrl) || !isValidUrl(ytUrl) || !isValidUrl(liUrl) || !isValidUrl(mapUrl)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid URL detected. Social media and map URLs must be valid HTTP/HTTPS links.'
    });
  }

  // Safe merge without losing unedited properties
  const updatedContact = {
    ...existingContact,
    collegeName: sanitizeText(body.collegeName ?? existingContact.collegeName ?? 'Jamal College of Science, Mayar'),
    
    email: {
      enabled: Boolean(body.email?.enabled ?? existingContact.email?.enabled ?? true),
      address: sanitizeText(body.email?.address ?? existingContact.email?.address ?? ''),
      displayText: sanitizeText(body.email?.displayText ?? existingContact.email?.displayText ?? ''),
      defaultSubject: sanitizeText(body.email?.defaultSubject ?? existingContact.email?.defaultSubject ?? ''),
      defaultMessage: sanitizeText(body.email?.defaultMessage ?? existingContact.email?.defaultMessage ?? '')
    },

    phone: {
      enabled: Boolean(body.phone?.enabled ?? existingContact.phone?.enabled ?? true),
      number: sanitizePhoneNumber(body.phone?.number ?? existingContact.phone?.number ?? ''),
      displayText: sanitizeText(body.phone?.displayText ?? existingContact.phone?.displayText ?? '')
    },

    whatsapp: {
      enabled: Boolean(body.whatsapp?.enabled ?? existingContact.whatsapp?.enabled ?? true),
      number: sanitizePhoneNumber(body.whatsapp?.number ?? existingContact.whatsapp?.number ?? ''),
      displayNumber: sanitizeText(body.whatsapp?.displayNumber ?? existingContact.whatsapp?.displayNumber ?? ''),
      message: sanitizeText(body.whatsapp?.message ?? existingContact.whatsapp?.message ?? '')
    },

    floatingWhatsapp: {
      enabled: Boolean(body.floatingWhatsapp?.enabled ?? existingContact.floatingWhatsapp?.enabled ?? true),
      buttonText: sanitizeText(body.floatingWhatsapp?.buttonText ?? existingContact.floatingWhatsapp?.buttonText ?? 'Contact on WhatsApp'),
      number: sanitizePhoneNumber(body.floatingWhatsapp?.number ?? existingContact.floatingWhatsapp?.number ?? body.whatsapp?.number ?? ''),
      message: sanitizeText(body.floatingWhatsapp?.message ?? existingContact.floatingWhatsapp?.message ?? ''),
      position: sanitizeText(body.floatingWhatsapp?.position ?? existingContact.floatingWhatsapp?.position ?? 'bottom-right')
    },

    address: {
      enabled: Boolean(body.address?.enabled ?? existingContact.address?.enabled ?? true),
      text: sanitizeText(body.address?.text ?? (typeof body.address === 'string' ? body.address : existingContact.address?.text) ?? '')
    },

    map: {
      enabled: Boolean(body.map?.enabled ?? existingContact.map?.enabled ?? false),
      latitude: sanitizeText(body.map?.latitude ?? existingContact.map?.latitude ?? ''),
      longitude: sanitizeText(body.map?.longitude ?? existingContact.map?.longitude ?? ''),
      googleMapsUrl: mapUrl
    },

    socialMedia: {
      facebook: {
        enabled: Boolean(body.socialMedia?.facebook?.enabled ?? existingContact.socialMedia?.facebook?.enabled ?? true),
        url: fbUrl
      },
      instagram: {
        enabled: Boolean(body.socialMedia?.instagram?.enabled ?? existingContact.socialMedia?.instagram?.enabled ?? true),
        url: igUrl
      },
      youtube: {
        enabled: Boolean(body.socialMedia?.youtube?.enabled ?? existingContact.socialMedia?.youtube?.enabled ?? false),
        url: ytUrl
      },
      linkedin: {
        enabled: Boolean(body.socialMedia?.linkedin?.enabled ?? existingContact.socialMedia?.linkedin?.enabled ?? false),
        url: liUrl
      }
    },

    officeHours: sanitizeText(body.officeHours ?? existingContact.officeHours ?? ''),
    admissionContact: sanitizeText(body.admissionContact ?? existingContact.admissionContact ?? '')
  };

  writeJsonFile('contact.json', updatedContact);
  return res.json({
    success: true,
    message: 'Contact details updated successfully.',
    data: updatedContact
  });
});


/* ==========================================================================
   NOTIFICATIONS MANAGEMENT
   ========================================================================== */

// GET /api/admin/notifications
router.get('/notifications', (_req: AuthenticatedRequest, res: Response) => {
  const notifications = readJsonFile<NotificationItem[]>('notifications.json', []);
  return res.json({ success: true, data: notifications });
});

// POST /api/admin/notifications
router.post('/notifications', (req: AuthenticatedRequest, res: Response) => {
  const { title, message, priority, status, showAsPopup } = req.body;

  if (!title || !message) {
    return res.status(400).json({ success: false, message: 'عنوان اور پیغام ضروری ہیں۔ (Title and message are required)' });
  }

  const notifications = readJsonFile<NotificationItem[]>('notifications.json', []);
  const newNotif: NotificationItem = {
    id: `notif-${Date.now()}`,
    title: title.trim(),
    message: message.trim(),
    status: status === 'expired' ? 'expired' : 'active',
    date: new Date().toISOString().split('T')[0],
    priority: priority || 'medium',
    showAsPopup: Boolean(showAsPopup)
  };

  notifications.unshift(newNotif);
  writeJsonFile('notifications.json', notifications);

  return res.json({ success: true, message: 'نیا نوٹیفکیشن جاری کر دیا گیا! (Notification posted)', data: newNotif });
});

// PUT /api/admin/notifications/:id
router.put('/notifications/:id', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const notifications = readJsonFile<NotificationItem[]>('notifications.json', []);
  const index = notifications.findIndex(n => n.id === id);

  if (index === -1) {
    return res.status(404).json({ success: false, message: 'نوٹیفکیشن نہیں ملا!' });
  }

  notifications[index] = {
    ...notifications[index],
    title: req.body.title !== undefined ? req.body.title.trim() : notifications[index].title,
    message: req.body.message !== undefined ? req.body.message.trim() : notifications[index].message,
    status: req.body.status === 'expired' ? 'expired' : 'active',
    priority: req.body.priority || notifications[index].priority,
    showAsPopup: req.body.showAsPopup !== undefined ? Boolean(req.body.showAsPopup) : notifications[index].showAsPopup
  };

  writeJsonFile('notifications.json', notifications);
  return res.json({ success: true, message: 'نوٹیفکیشن اپڈیٹ ہو گیا۔', data: notifications[index] });
});

// DELETE /api/admin/notifications/:id
router.delete('/notifications/:id', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const targetId = String(id).trim();
  const notifications = readJsonFile<NotificationItem[]>('notifications.json', []);
  const filtered = notifications.filter(n => String(n.id).trim() !== targetId);

  if (filtered.length === notifications.length) {
    return res.status(404).json({ success: false, message: 'نوٹیفکیشن نہیں ملا! (Notification not found)' });
  }

  const saved = writeJsonFile('notifications.json', filtered);
  if (!saved) {
    return res.status(500).json({ success: false, message: 'ڈیٹا ڈیلیٹ کرنے میں ناکامی! (Failed to save deletion)' });
  }

  return res.json({ success: true, message: 'نوٹیفکیشن حذف کر دیا گیا۔ (Notification deleted)' });
});


/* ==========================================================================
   GALLERY MANAGEMENT
   ========================================================================== */

// GET /api/admin/gallery
router.get('/gallery', (_req: AuthenticatedRequest, res: Response) => {
  const gallery = readJsonFile<GalleryItem[]>('gallery.json', []);
  return res.json({ success: true, data: gallery });
});

// POST /api/admin/gallery
router.post('/gallery', (req: AuthenticatedRequest, res: Response) => {
  const { title, description, imageUrl, category, status } = req.body;

  if (!title || !imageUrl) {
    return res.status(400).json({ success: false, message: 'تصویر کا عنوان اور تصویر کا لنک/ڈیٹا ضروری ہے۔' });
  }

  const gallery = readJsonFile<GalleryItem[]>('gallery.json', []);
  const newItem: GalleryItem = {
    id: `gal-${Date.now()}`,
    title: title.trim(),
    description: description ? description.trim() : '',
    imageUrl,
    category: category ? category.trim() : 'Events',
    status: status === 'hidden' ? 'hidden' : 'active',
    date: new Date().toISOString().split('T')[0]
  };

  gallery.unshift(newItem);
  writeJsonFile('gallery.json', gallery);

  return res.json({ success: true, message: 'گیلری میں تصویر شامل کر دی گئی۔', data: newItem });
});

// PUT /api/admin/gallery/:id
router.put('/gallery/:id', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const gallery = readJsonFile<GalleryItem[]>('gallery.json', []);
  const index = gallery.findIndex(g => g.id === id);

  if (index === -1) {
    return res.status(404).json({ success: false, message: 'گیلری کا ائٹم نہیں ملا!' });
  }

  gallery[index] = {
    ...gallery[index],
    title: req.body.title !== undefined ? req.body.title.trim() : gallery[index].title,
    description: req.body.description !== undefined ? req.body.description.trim() : gallery[index].description,
    imageUrl: req.body.imageUrl !== undefined ? req.body.imageUrl : gallery[index].imageUrl,
    category: req.body.category !== undefined ? req.body.category.trim() : gallery[index].category,
    status: req.body.status === 'hidden' ? 'hidden' : 'active'
  };

  writeJsonFile('gallery.json', gallery);
  return res.json({ success: true, message: 'گیلری ائٹم اپڈیٹ کر دیا گیا۔', data: gallery[index] });
});

// DELETE /api/admin/gallery/:id
router.delete('/gallery/:id', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const targetId = String(id).trim();
  const gallery = readJsonFile<GalleryItem[]>('gallery.json', []);
  const filtered = gallery.filter(g => String(g.id).trim() !== targetId);

  if (filtered.length === gallery.length) {
    return res.status(404).json({ success: false, message: 'گیلری کا ائٹم نہیں ملا! (Gallery item not found)' });
  }

  const saved = writeJsonFile('gallery.json', filtered);
  if (!saved) {
    return res.status(500).json({ success: false, message: 'ڈیٹا ڈیلیٹ کرنے میں ناکامی! (Failed to save deletion)' });
  }

  return res.json({ success: true, message: 'گیلری سے ائٹم حذف ہو گیا۔ (Gallery item deleted)' });
});


/* ==========================================================================
   SETTINGS MANAGEMENT
   ========================================================================== */

// GET /api/admin/settings
router.get('/settings', (_req: AuthenticatedRequest, res: Response) => {
  const settings = readJsonFile<CollegeSettings>('settings.json', {
    collegeName: 'Jamal College of Sciences, Mayar',
    logoUrl: '/logo.svg',
    websiteTitle: 'Jamal College of Sciences, Mayar',
    description: '',
    popupEnabled: true,
    popupDelay: 3000,
    popupMessage: '',
    theme: 'blue-gold'
  });
  return res.json({ success: true, data: settings });
});

// PUT /api/admin/settings
router.put('/settings', (req: AuthenticatedRequest, res: Response) => {
  const current = readJsonFile<CollegeSettings>('settings.json', {
    collegeName: 'Jamal College of Sciences, Mayar',
    logoUrl: '/logo.svg',
    websiteTitle: 'Jamal College of Sciences, Mayar',
    description: '',
    popupEnabled: true,
    popupDelay: 3000,
    popupMessage: '',
    theme: 'blue-gold'
  });

  const updatedSettings: CollegeSettings = {
    ...current,
    collegeName: req.body.collegeName || current.collegeName,
    logoUrl: req.body.logoUrl || current.logoUrl,
    websiteTitle: req.body.websiteTitle || current.websiteTitle,
    description: req.body.description !== undefined ? req.body.description : current.description,
    popupEnabled: req.body.popupEnabled !== undefined ? Boolean(req.body.popupEnabled) : current.popupEnabled,
    popupDelay: req.body.popupDelay !== undefined ? Number(req.body.popupDelay) : current.popupDelay,
    popupMessage: req.body.popupMessage !== undefined ? req.body.popupMessage : current.popupMessage,
    theme: req.body.theme || current.theme
  };

  writeJsonFile('settings.json', updatedSettings);
  return res.json({ success: true, message: 'Settings saved successfully!', data: updatedSettings });
});


/* ==========================================================================
   CAROUSEL MANAGEMENT
   ========================================================================== */

// GET /api/admin/carousel
router.get('/carousel', (_req: AuthenticatedRequest, res: Response) => {
  const slides = readJsonFile<CarouselSlide[]>('carousel.json', []);
  return res.json({ success: true, data: slides });
});

// POST /api/admin/carousel
router.post('/carousel', (req: AuthenticatedRequest, res: Response) => {
  const { title, subtitle, imageUrl, badge, status } = req.body;

  if (!title || !imageUrl) {
    return res.status(400).json({ success: false, message: 'Slide title and image URL are required.' });
  }

  const slides = readJsonFile<CarouselSlide[]>('carousel.json', []);
  const newSlide: CarouselSlide = {
    id: `slide-${Date.now()}`,
    title: title.trim(),
    subtitle: subtitle ? subtitle.trim() : '',
    imageUrl,
    badge: badge ? badge.trim() : 'Jamal College',
    status: status === 'hidden' ? 'hidden' : 'active',
    order: slides.length + 1
  };

  slides.unshift(newSlide);
  writeJsonFile('carousel.json', slides);

  return res.json({ success: true, message: 'Carousel slide added successfully!', data: newSlide });
});

// PUT /api/admin/carousel/:id
router.put('/carousel/:id', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const slides = readJsonFile<CarouselSlide[]>('carousel.json', []);
  const index = slides.findIndex(s => s.id === id);

  if (index === -1) {
    return res.status(404).json({ success: false, message: 'Slide not found!' });
  }

  slides[index] = {
    ...slides[index],
    title: req.body.title !== undefined ? req.body.title.trim() : slides[index].title,
    subtitle: req.body.subtitle !== undefined ? req.body.subtitle.trim() : slides[index].subtitle,
    imageUrl: req.body.imageUrl !== undefined ? req.body.imageUrl : slides[index].imageUrl,
    badge: req.body.badge !== undefined ? req.body.badge.trim() : slides[index].badge,
    status: req.body.status === 'hidden' ? 'hidden' : 'active',
    order: req.body.order !== undefined ? Number(req.body.order) : slides[index].order
  };

  writeJsonFile('carousel.json', slides);
  return res.json({ success: true, message: 'Slide updated successfully!', data: slides[index] });
});

// DELETE /api/admin/carousel/:id
router.delete('/carousel/:id', (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const targetId = String(id).trim();
  const slides = readJsonFile<CarouselSlide[]>('carousel.json', []);
  const filtered = slides.filter(s => String(s.id).trim() !== targetId);

  if (filtered.length === slides.length) {
    return res.status(404).json({ success: false, message: 'Slide not found.' });
  }

  const saved = writeJsonFile('carousel.json', filtered);
  if (!saved) {
    return res.status(500).json({ success: false, message: 'Failed to delete slide.' });
  }

  return res.json({ success: true, message: 'Slide deleted successfully.' });
});

/* ==========================================================================
   INQUIRIES MANAGEMENT
   ========================================================================== */

// GET /api/admin/inquiries
router.get('/inquiries', (_req: AuthenticatedRequest, res: Response) => {
  const inquiries = readJsonFile<Array<Record<string, string>>>('inquiries.json', []);
  return res.json({ success: true, data: inquiries });
});

// DELETE /api/admin/inquiries/:id
router.delete('/inquiries/:id', (req: AuthenticatedRequest, res: Response) => {
  const targetId = String(req.params.id).trim();
  const inquiries = readJsonFile<Array<Record<string, string>>>('inquiries.json', []);
  const filtered = inquiries.filter(item => String(item.id).trim() !== targetId);

  if (filtered.length === inquiries.length) {
    return res.status(404).json({ success: false, message: 'Inquiry not found.' });
  }

  writeJsonFile('inquiries.json', filtered);
  return res.json({ success: true, message: 'Inquiry deleted successfully.' });
});

export default router;
