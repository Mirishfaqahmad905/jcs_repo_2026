import type { Request, Response, NextFunction, RequestHandler } from 'express';
import type {
  Teacher,
  Program,
  NotificationItem,
  GalleryItem,
  CollegeSettings,
  CarouselSlide,
  AdmissionInfo,
  AboutInfo,
  InquiryStatus
} from '../src/types.js';

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; status: number; message: string };

/**
 * Strip HTML tags and control characters from untrusted text.
 */
export function stripHtml(input: string): string {
  return input
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]*>?/gm, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
}

export function cleanString(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return stripHtml(value).slice(0, maxLength);
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function isPayloadTooLarge(body: unknown, maxBytes: number): boolean {
  try {
    return Buffer.byteLength(JSON.stringify(body ?? {}), 'utf8') > maxBytes;
  } catch {
    return true;
  }
}

export function isValidEmail(email: string): boolean {
  if (!email) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 160;
}

export function isValidPhone(phone: string): boolean {
  if (!phone) return true;
  const digits = phone.replace(/[^\d]/g, '');
  return /^[\d+\-()\s]{7,25}$/.test(phone) && digits.length >= 7 && digits.length <= 15;
}

export function sanitizePhoneNumber(num: unknown): string {
  if (typeof num !== 'string') return '';
  return num.replace(/javascript:|data:|vbscript:/gi, '').replace(/[^\d+]/g, '').slice(0, 20);
}

export function isValidSafeUrl(urlStr: string): boolean {
  if (!urlStr) return true;
  if (urlStr.startsWith('/') && !urlStr.startsWith('//')) {
    return !/[\s"'<>]/.test(urlStr);
  }
  try {
    const parsed = new URL(urlStr);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isValidImageUrlOrData(urlStr: string, maxDataLength = 2_500_000): boolean {
  if (!urlStr) return false;
  if (urlStr.startsWith('data:image/')) {
    if (urlStr.length > maxDataLength) return false;
    return /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(urlStr);
  }
  return isValidSafeUrl(urlStr);
}

export function validateInquiryPayload(
  body: unknown,
  forcedSource?: 'admissions' | 'contact'
): ValidationResult<{
  name: string;
  phone: string;
  email: string;
  program: string;
  subject: string;
  message: string;
  source: 'admissions' | 'contact';
}> {
  if (!isPlainObject(body)) {
    return { ok: false, status: 400, message: 'Invalid request payload.' };
  }
  if (isPayloadTooLarge(body, 20_000)) {
    return { ok: false, status: 413, message: 'Submission payload is too large.' };
  }

  const name = cleanString(body.name, 120);
  const phone = cleanString(body.phone, 30);
  const email = cleanString(body.email, 160);
  const program = cleanString(body.program, 80);
  const source: 'admissions' | 'contact' =
    forcedSource ?? (body.source === 'contact' ? 'contact' : 'admissions');
  const defaultSubject =
    source === 'admissions'
      ? program
        ? `Admission Inquiry - ${program}`
        : 'Admission Inquiry'
      : 'General Inquiry';
  const subject = cleanString(body.subject, 160) || defaultSubject;
  const message = cleanString(body.message, 2000);

  if (name.length < 2) {
    return { ok: false, status: 400, message: 'Please enter a valid name (at least 2 characters).' };
  }
  if (message.length < 5) {
    return { ok: false, status: 400, message: 'Please enter a message (at least 5 characters).' };
  }
  if (!phone && !email) {
    return {
      ok: false,
      status: 400,
      message: 'Please provide a phone number or email address so we can respond.'
    };
  }
  if (phone && !isValidPhone(phone)) {
    return { ok: false, status: 400, message: 'Please provide a valid phone number.' };
  }
  if (email && !isValidEmail(email)) {
    return { ok: false, status: 400, message: 'Please provide a valid email address.' };
  }

  return {
    ok: true,
    value: { name, phone, email, program, subject, message, source }
  };
}

export function validateInquiryStatus(body: unknown): ValidationResult<InquiryStatus> {
  if (!isPlainObject(body) || typeof body.status !== 'string') {
    return { ok: false, status: 400, message: 'A valid status (new, read, or resolved) is required.' };
  }
  const s = body.status.trim().toLowerCase();
  if (s !== 'new' && s !== 'read' && s !== 'resolved') {
    return { ok: false, status: 400, message: 'Status must be new, read, or resolved.' };
  }
  return { ok: true, value: s };
}

export function validateTeacherInput(
  body: unknown,
  current?: Teacher
): ValidationResult<Omit<Teacher, 'id'>> {
  if (!isPlainObject(body)) {
    return { ok: false, status: 400, message: 'Invalid faculty payload.' };
  }
  if (isPayloadTooLarge(body, 30_000)) {
    return { ok: false, status: 413, message: 'Faculty payload is too large.' };
  }

  const name = body.name !== undefined ? cleanString(body.name, 120) : current?.name || '';
  const subject = body.subject !== undefined ? cleanString(body.subject, 120) : current?.subject || '';

  if (!name) {
    return { ok: false, status: 400, message: 'Faculty name is required.' };
  }
  if (!subject) {
    return { ok: false, status: 400, message: 'Subject or role is required.' };
  }

  const designationRaw =
    body.designation !== undefined ? cleanString(body.designation, 120) : current?.designation;
  const designation = designationRaw || 'Faculty Member';

  const statusVal = body.status !== undefined ? body.status : current?.status;
  const status: 'active' | 'disabled' = statusVal === 'disabled' ? 'disabled' : 'active';

  // Rule: NO teacher images/photos/avatars allowed anywhere — always forced empty.
  return {
    ok: true,
    value: {
      name,
      photo: '',
      subject,
      designation,
      qualification:
        body.qualification !== undefined ? cleanString(body.qualification, 200) : current?.qualification || '',
      experience:
        body.experience !== undefined ? cleanString(body.experience, 120) : current?.experience || '',
      age:
        body.age !== undefined && body.age !== null
          ? cleanString(String(body.age), 10)
          : current?.age || '',
      address: body.address !== undefined ? cleanString(body.address, 250) : current?.address || '',
      biography: body.biography !== undefined ? cleanString(body.biography, 2000) : current?.biography || '',
      status
    }
  };
}

export function validateProgramInput(
  body: unknown,
  current?: Program
): ValidationResult<Omit<Program, 'id'>> {
  if (!isPlainObject(body)) {
    return { ok: false, status: 400, message: 'Invalid program payload.' };
  }
  if (isPayloadTooLarge(body, 30_000)) {
    return { ok: false, status: 413, message: 'Program payload is too large.' };
  }

  const name = body.name !== undefined ? cleanString(body.name, 120) : current?.name || '';
  if (!name) {
    return { ok: false, status: 400, message: 'Program name is required.' };
  }

  let subjects: string[] = current?.subjects || [];
  if (Array.isArray(body.subjects)) {
    subjects = body.subjects
      .map((s) => cleanString(s, 80))
      .filter(Boolean)
      .slice(0, 20);
  } else if (typeof body.subjects === 'string') {
    subjects = body.subjects
      .split(',')
      .map((s) => cleanString(s, 80))
      .filter(Boolean)
      .slice(0, 20);
  }

  const statusVal = body.status !== undefined ? body.status : current?.status;
  const status: 'active' | 'inactive' = statusVal === 'inactive' ? 'inactive' : 'active';

  return {
    ok: true,
    value: {
      name,
      description:
        body.description !== undefined ? cleanString(body.description, 2000) : current?.description || '',
      subjects,
      whoIsItFor:
        body.whoIsItFor !== undefined ? cleanString(body.whoIsItFor, 1000) : current?.whoIsItFor || '',
      eligibility:
        body.eligibility !== undefined
          ? cleanString(body.eligibility, 300)
          : current?.eligibility || 'Matriculation (SSC)',
      duration:
        body.duration !== undefined
          ? cleanString(body.duration, 120)
          : current?.duration || '2 Years (Part-I & Part-II)',
      status
    }
  };
}

export function validateNotificationInput(
  body: unknown,
  current?: NotificationItem
): ValidationResult<Omit<NotificationItem, 'id'>> {
  if (!isPlainObject(body)) {
    return { ok: false, status: 400, message: 'Invalid notice payload.' };
  }
  if (isPayloadTooLarge(body, 25_000)) {
    return { ok: false, status: 413, message: 'Notice payload is too large.' };
  }

  const title = body.title !== undefined ? cleanString(body.title, 160) : current?.title || '';
  const message = body.message !== undefined ? cleanString(body.message, 3000) : current?.message || '';
  if (!title || !message) {
    return { ok: false, status: 400, message: 'Notice title and message are required.' };
  }

  const priorityRaw = body.priority !== undefined ? body.priority : current?.priority;
  const priority: 'high' | 'medium' | 'low' =
    priorityRaw === 'high' || priorityRaw === 'low' ? priorityRaw : 'medium';

  const statusRaw = body.status !== undefined ? body.status : current?.status;
  const status: 'active' | 'expired' = statusRaw === 'expired' ? 'expired' : 'active';

  const date =
    body.date !== undefined
      ? cleanString(body.date, 30) || new Date().toISOString().split('T')[0]
      : current?.date || new Date().toISOString().split('T')[0];

  return {
    ok: true,
    value: {
      title,
      message,
      priority,
      status,
      date,
      showAsPopup:
        body.showAsPopup !== undefined ? Boolean(body.showAsPopup) : Boolean(current?.showAsPopup)
    }
  };
}

export function validateGalleryInput(
  body: unknown,
  current?: GalleryItem
): ValidationResult<Omit<GalleryItem, 'id'>> {
  if (!isPlainObject(body)) {
    return { ok: false, status: 400, message: 'Invalid gallery payload.' };
  }

  const title = body.title !== undefined ? cleanString(body.title, 160) : current?.title || '';
  const rawUrl =
    body.imageUrl !== undefined
      ? typeof body.imageUrl === 'string'
        ? body.imageUrl.trim()
        : ''
      : current?.imageUrl || '';

  if (!title) {
    return { ok: false, status: 400, message: 'Gallery item title is required.' };
  }
  if (!isValidImageUrlOrData(rawUrl)) {
    return {
      ok: false,
      status: 400,
      message: 'A valid http(s), relative path, or compressed image upload is required.'
    };
  }

  const statusRaw = body.status !== undefined ? body.status : current?.status;
  const status: 'active' | 'hidden' = statusRaw === 'hidden' ? 'hidden' : 'active';

  const orderRaw = body.order !== undefined ? Number(body.order) : current?.order;
  const order =
    orderRaw !== undefined && Number.isFinite(orderRaw) && orderRaw >= 0 && orderRaw <= 9999
      ? Math.round(orderRaw)
      : current?.order;

  const source =
    body.source !== undefined ? cleanString(body.source, 80) : current?.source;
  const facebookPhotoId =
    body.facebookPhotoId !== undefined
      ? cleanString(body.facebookPhotoId, 80)
      : current?.facebookPhotoId;

  return {
    ok: true,
    value: {
      title,
      description:
        body.description !== undefined ? cleanString(body.description, 1000) : current?.description || '',
      imageUrl: rawUrl,
      category:
        body.category !== undefined ? cleanString(body.category, 80) || 'Events' : current?.category || 'Events',
      status,
      date:
        body.date !== undefined
          ? cleanString(body.date, 30) || new Date().toISOString().split('T')[0]
          : current?.date || new Date().toISOString().split('T')[0],
      ...(source ? { source } : {}),
      ...(order !== undefined ? { order } : {}),
      ...(facebookPhotoId ? { facebookPhotoId } : {}),
      ...(body.addToCarousel !== undefined
        ? { addToCarousel: Boolean(body.addToCarousel) }
        : current?.addToCarousel !== undefined
          ? { addToCarousel: current.addToCarousel }
          : {})
    }
  };
}

export function validateCarouselInput(
  body: unknown,
  current?: CarouselSlide,
  defaultOrder = 1
): ValidationResult<Omit<CarouselSlide, 'id'>> {
  if (!isPlainObject(body)) {
    return { ok: false, status: 400, message: 'Invalid carousel payload.' };
  }

  const title = body.title !== undefined ? cleanString(body.title, 160) : current?.title || '';
  const rawUrl =
    body.imageUrl !== undefined
      ? typeof body.imageUrl === 'string'
        ? body.imageUrl.trim()
        : ''
      : current?.imageUrl || '';

  if (!title) {
    return { ok: false, status: 400, message: 'Slide title is required.' };
  }
  if (!isValidImageUrlOrData(rawUrl, 3_500_000)) {
    return { ok: false, status: 400, message: 'A valid slide image URL or image upload is required.' };
  }

  const statusRaw = body.status !== undefined ? body.status : current?.status;
  const status: 'active' | 'hidden' = statusRaw === 'hidden' ? 'hidden' : 'active';

  const orderRaw = body.order !== undefined ? Number(body.order) : current?.order ?? defaultOrder;
  const order = Number.isFinite(orderRaw) && orderRaw >= 0 && orderRaw <= 9999 ? orderRaw : defaultOrder;

  const source =
    body.source !== undefined ? cleanString(body.source, 80) : current?.source;
  const facebookPhotoId =
    body.facebookPhotoId !== undefined
      ? cleanString(body.facebookPhotoId, 80)
      : current?.facebookPhotoId;
  const galleryId =
    body.galleryId !== undefined ? cleanString(body.galleryId, 80) : current?.galleryId;

  return {
    ok: true,
    value: {
      title,
      subtitle: body.subtitle !== undefined ? cleanString(body.subtitle, 300) : current?.subtitle || '',
      imageUrl: rawUrl,
      badge: body.badge !== undefined ? cleanString(body.badge, 80) : current?.badge || 'Jamal College',
      status,
      order,
      ...(source ? { source } : {}),
      ...(facebookPhotoId ? { facebookPhotoId } : {}),
      ...(galleryId ? { galleryId } : {})
    }
  };
}

export function validateAdmissionsInput(
  body: unknown,
  current: AdmissionInfo
): ValidationResult<AdmissionInfo> {
  if (!isPlainObject(body)) {
    return { ok: false, status: 400, message: 'Invalid admissions payload.' };
  }
  if (isPayloadTooLarge(body, 40_000)) {
    return { ok: false, status: 413, message: 'Admissions payload is too large.' };
  }

  const contactEmail =
    body.contactEmail !== undefined ? cleanString(body.contactEmail, 160) : current.contactEmail;
  if (contactEmail && !isValidEmail(contactEmail)) {
    return { ok: false, status: 400, message: 'Please provide a valid admissions email address.' };
  }

  const importantDates = Array.isArray(body.importantDates)
    ? body.importantDates
        .filter((d): d is Record<string, unknown> => isPlainObject(d))
        .map((d) => ({
          event: cleanString(d.event, 160),
          date: cleanString(d.date, 80)
        }))
        .filter((d) => d.event || d.date)
        .slice(0, 30)
    : current.importantDates;

  return {
    ok: true,
    value: {
      status: body.status === 'closed' ? 'closed' : body.status === 'open' ? 'open' : current.status,
      announcement:
        body.announcement !== undefined ? cleanString(body.announcement, 1000) : current.announcement,
      availablePrograms: Array.isArray(body.availablePrograms)
        ? body.availablePrograms.map((p) => cleanString(p, 80)).filter(Boolean).slice(0, 10)
        : current.availablePrograms,
      instructions:
        body.instructions !== undefined ? cleanString(body.instructions, 4000) : current.instructions,
      requiredDocuments: Array.isArray(body.requiredDocuments)
        ? body.requiredDocuments.map((d) => cleanString(d, 250)).filter(Boolean).slice(0, 30)
        : current.requiredDocuments,
      importantDates,
      eligibilityInfo:
        body.eligibilityInfo !== undefined
          ? cleanString(body.eligibilityInfo, 1500)
          : current.eligibilityInfo,
      contactPhone:
        body.contactPhone !== undefined ? cleanString(body.contactPhone, 40) : current.contactPhone,
      contactEmail
    }
  };
}

export function validateAboutInput(body: unknown, current: AboutInfo): ValidationResult<AboutInfo> {
  if (!isPlainObject(body)) {
    return { ok: false, status: 400, message: 'Invalid about payload.' };
  }
  if (isPayloadTooLarge(body, 40_000)) {
    return { ok: false, status: 413, message: 'About payload is too large.' };
  }

  return {
    ok: true,
    value: {
      collegeName:
        body.collegeName !== undefined
          ? cleanString(body.collegeName, 160) || current.collegeName
          : current.collegeName,
      introduction:
        body.introduction !== undefined ? cleanString(body.introduction, 2500) : current.introduction,
      mission: body.mission !== undefined ? cleanString(body.mission, 2000) : current.mission,
      vision: body.vision !== undefined ? cleanString(body.vision, 2000) : current.vision,
      history: body.history !== undefined ? cleanString(body.history, 3000) : current.history,
      educationalEnvironment:
        body.educationalEnvironment !== undefined
          ? cleanString(body.educationalEnvironment, 2500)
          : current.educationalEnvironment,
      teachingPhilosophy:
        body.teachingPhilosophy !== undefined
          ? cleanString(body.teachingPhilosophy, 2500)
          : current.teachingPhilosophy
    }
  };
}

export function validateSettingsInput(
  body: unknown,
  current: CollegeSettings
): ValidationResult<CollegeSettings> {
  if (!isPlainObject(body)) {
    return { ok: false, status: 400, message: 'Invalid settings payload.' };
  }
  if (isPayloadTooLarge(body, 25_000)) {
    return { ok: false, status: 413, message: 'Settings payload is too large.' };
  }

  const rawLogo =
    body.logoUrl !== undefined
      ? typeof body.logoUrl === 'string'
        ? body.logoUrl.trim()
        : ''
      : current.logoUrl;
  if (rawLogo && !isValidImageUrlOrData(rawLogo, 500_000)) {
    return { ok: false, status: 400, message: 'Invalid logo URL.' };
  }

  const delayRaw = body.popupDelay !== undefined ? Number(body.popupDelay) : current.popupDelay;
  const popupDelay = Number.isFinite(delayRaw) ? Math.min(Math.max(Math.round(delayRaw), 0), 60000) : 3000;

  return {
    ok: true,
    value: {
      collegeName:
        body.collegeName !== undefined
          ? cleanString(body.collegeName, 160) || current.collegeName
          : current.collegeName,
      logoUrl: rawLogo || current.logoUrl || '/logo.svg',
      websiteTitle:
        body.websiteTitle !== undefined
          ? cleanString(body.websiteTitle, 160) || current.websiteTitle
          : current.websiteTitle,
      description:
        body.description !== undefined ? cleanString(body.description, 500) : current.description,
      established:
        body.established !== undefined ? cleanString(body.established, 20) : current.established || '2015',
      statsNote: body.statsNote !== undefined ? cleanString(body.statsNote, 300) : current.statsNote || '',
      popupEnabled:
        body.popupEnabled !== undefined ? Boolean(body.popupEnabled) : Boolean(current.popupEnabled),
      popupDelay,
      popupMessage:
        body.popupMessage !== undefined ? cleanString(body.popupMessage, 1000) : current.popupMessage,
      theme: body.theme !== undefined ? cleanString(body.theme, 40) || current.theme : current.theme
    }
  };
}

/**
 * Wrap async Express handlers so unexpected rejections return clean JSON errors.
 */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch((err) => {
      console.error('Route error:', err instanceof Error ? err.message : 'Unknown error');
      if (res.headersSent) return;
      res.status(500).json({ success: false, message: 'Internal server error.' });
    });
  };
}
