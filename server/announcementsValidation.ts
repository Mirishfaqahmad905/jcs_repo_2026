import type {
  Announcement,
  AnnouncementType,
  AnnouncementStatus,
  AnnouncementApplicationStatus
} from '../src/types.js';
import {
  cleanString,
  isPlainObject,
  isPayloadTooLarge,
  isValidEmail,
  isValidPhone,
  type ValidationResult
} from './validation.js';

export const ALLOWED_PROGRAMS = ['Pre-Medical', 'Pre-Engineering', 'Computer Science'] as const;
export type AllowedProgram = (typeof ALLOWED_PROGRAMS)[number];

/**
 * Strip HTML tags while preserving line breaks (\n) for multi-line plain text.
 */
export function cleanMultilineText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]*>?/gm, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

export function isHttpUrl(urlStr: string): boolean {
  if (!urlStr) return true;
  try {
    const parsed = new URL(urlStr);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isValidIsoDate(value: string): boolean {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * Returns today's date in PKT (UTC+5) as YYYY-MM-DD so deadlines match Mayar, Dir Lower.
 */
export function getTodayPkt(): string {
  return new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
}

export function computeAnnouncementState(
  item: Announcement,
  today = getTodayPkt()
): Announcement & { isOpen: boolean; daysLeft: number | null } {
  const isPastDeadline = Boolean(item.lastDate && isValidIsoDate(item.lastDate) && today > item.lastDate);
  const isOpen = item.status === 'open' && !isPastDeadline;

  let daysLeft: number | null = null;
  if (isOpen && item.lastDate && isValidIsoDate(item.lastDate)) {
    const [ty, tm, td] = today.split('-').map(Number);
    const [ly, lm, ld] = item.lastDate.split('-').map(Number);
    const diffMs = Date.UTC(ly, lm - 1, ld) - Date.UTC(ty, tm - 1, td);
    daysLeft = Math.max(0, Math.round(diffMs / 86_400_000));
  }

  return {
    ...item,
    isOpen,
    daysLeft
  };
}

export function sortPublicAnnouncements(items: Announcement[]): Announcement[] {
  return [...items].sort((a, b) => {
    const orderDiff = (Number(a.order) || 0) - (Number(b.order) || 0);
    if (orderDiff !== 0) return orderDiff;
    const aDate = a.lastDate || '9999-12-31';
    const bDate = b.lastDate || '9999-12-31';
    if (aDate !== bDate) return aDate.localeCompare(bDate);
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });
}

export function validateAnnouncementInput(
  body: unknown,
  current?: Announcement
): ValidationResult<Omit<Announcement, 'id' | 'createdAt' | 'updatedAt'>> {
  if (!isPlainObject(body)) {
    return { ok: false, status: 400, message: 'Invalid announcement payload.' };
  }
  if (isPayloadTooLarge(body, 60_000)) {
    return { ok: false, status: 413, message: 'Announcement payload is too large.' };
  }

  const title = body.title !== undefined ? cleanString(body.title, 180) : current?.title || '';
  if (title.length < 2) {
    return { ok: false, status: 400, message: 'Announcement title is required (at least 2 characters).' };
  }

  const rawType = body.type !== undefined ? body.type : current?.type;
  if (rawType !== 'admission' && rawType !== 'scholarship') {
    return { ok: false, status: 400, message: 'Type must be either "admission" or "scholarship".' };
  }
  const type: AnnouncementType = rawType;

  const description =
    body.description !== undefined ? cleanMultilineText(body.description, 5000) : current?.description || '';
  if (!description) {
    return { ok: false, status: 400, message: 'Announcement description is required.' };
  }

  const imageUrl =
    body.imageUrl !== undefined
      ? typeof body.imageUrl === 'string'
        ? body.imageUrl.trim()
        : ''
      : current?.imageUrl || '';
  if (imageUrl && (!isHttpUrl(imageUrl) || imageUrl.length > 1000)) {
    return { ok: false, status: 400, message: 'Image URL must be a valid http(s) URL.' };
  }

  const applyLink =
    body.applyLink !== undefined
      ? typeof body.applyLink === 'string'
        ? body.applyLink.trim()
        : ''
      : current?.applyLink || '';
  if (applyLink && (!isHttpUrl(applyLink) || applyLink.length > 1000)) {
    return { ok: false, status: 400, message: 'Apply link must be a valid http(s) URL.' };
  }

  const startDate =
    body.startDate !== undefined
      ? typeof body.startDate === 'string'
        ? body.startDate.trim()
        : ''
      : current?.startDate || '';
  const lastDate =
    body.lastDate !== undefined
      ? typeof body.lastDate === 'string'
        ? body.lastDate.trim()
        : ''
      : current?.lastDate || '';

  if (startDate && !isValidIsoDate(startDate)) {
    return { ok: false, status: 400, message: 'Start date must be a valid YYYY-MM-DD date.' };
  }
  if (lastDate && !isValidIsoDate(lastDate)) {
    return { ok: false, status: 400, message: 'Last date must be a valid YYYY-MM-DD date.' };
  }
  if (startDate && lastDate && lastDate < startDate) {
    return { ok: false, status: 400, message: 'Last date cannot be earlier than start date.' };
  }

  const rawStatus = body.status !== undefined ? body.status : current?.status ?? 'open';
  if (rawStatus !== 'open' && rawStatus !== 'closed') {
    return { ok: false, status: 400, message: 'Status must be either "open" or "closed".' };
  }
  const status: AnnouncementStatus = rawStatus;

  const orderRaw = body.order !== undefined ? Number(body.order) : current?.order ?? 0;
  if (!Number.isFinite(orderRaw) || orderRaw < -999 || orderRaw > 9999) {
    return { ok: false, status: 400, message: 'Order must be a number between -999 and 9999.' };
  }

  return {
    ok: true,
    value: {
      title,
      type,
      description,
      imageUrl,
      startDate,
      lastDate,
      eligibility:
        body.eligibility !== undefined
          ? cleanMultilineText(body.eligibility, 2000)
          : current?.eligibility || '',
      requiredDocuments:
        body.requiredDocuments !== undefined
          ? cleanMultilineText(body.requiredDocuments, 2000)
          : current?.requiredDocuments || '',
      amount: body.amount !== undefined ? cleanString(body.amount, 160) : current?.amount || '',
      applyLink,
      useBuiltInForm:
        body.useBuiltInForm !== undefined
          ? Boolean(body.useBuiltInForm)
          : current?.useBuiltInForm ?? true,
      status,
      visible: body.visible !== undefined ? Boolean(body.visible) : current?.visible ?? true,
      showOnHomepage:
        body.showOnHomepage !== undefined
          ? Boolean(body.showOnHomepage)
          : current?.showOnHomepage ?? true,
      order: Math.round(orderRaw)
    }
  };
}

export interface DecodedImageUpload {
  safeFilename: string;
  contentType: 'image/png' | 'image/jpeg' | 'image/webp';
  buffer: Buffer;
}

const MIME_TO_EXT: Record<string, 'png' | 'jpg' | 'webp'> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp'
};

function matchesImageMagicBytes(buffer: Buffer, ext: 'png' | 'jpg' | 'webp'): boolean {
  if (ext === 'png') {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (ext === 'jpg') {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (ext === 'webp') {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

/**
 * Validate a base64 JSON image upload (PNG/JPG/WEBP only) by MIME allowlist, size limit, and magic bytes.
 */
export function validateBase64ImageUpload(
  body: unknown,
  maxBytes: number
): ValidationResult<DecodedImageUpload> {
  if (!isPlainObject(body)) {
    return { ok: false, status: 400, message: 'Invalid image upload payload.' };
  }

  const rawType = typeof body.contentType === 'string' ? body.contentType.trim().toLowerCase() : '';
  const ext = MIME_TO_EXT[rawType];
  if (!ext) {
    return { ok: false, status: 400, message: 'Only PNG, JPG, and WEBP image files are allowed.' };
  }

  const rawBase64 = typeof body.dataBase64 === 'string' ? body.dataBase64.trim() : '';
  if (!rawBase64) {
    return { ok: false, status: 400, message: 'Image data is required.' };
  }

  const stripped = rawBase64.includes(',') ? rawBase64.split(',').pop() || '' : rawBase64;
  if (!/^[A-Za-z0-9+/=\s]+$/.test(stripped)) {
    return { ok: false, status: 400, message: 'Invalid base64 image encoding.' };
  }

  const buffer = Buffer.from(stripped.replace(/\s+/g, ''), 'base64');
  if (buffer.length === 0) {
    return { ok: false, status: 400, message: 'Uploaded image file is empty.' };
  }
  if (buffer.length > maxBytes) {
    const mb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    return { ok: false, status: 413, message: `Image file exceeds the ${mb} MB size limit.` };
  }

  if (!matchesImageMagicBytes(buffer, ext)) {
    return {
      ok: false,
      status: 400,
      message: 'File contents do not match a valid PNG, JPG, or WEBP image.'
    };
  }

  const rawName = typeof body.filename === 'string' ? body.filename : `image.${ext}`;
  const baseOnly = rawName
    .replace(/^.*[\\/]/, '')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);

  const normalizedMime: 'image/png' | 'image/jpeg' | 'image/webp' =
    ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';

  return {
    ok: true,
    value: {
      safeFilename: `${baseOnly || 'upload'}.${ext}`,
      contentType: normalizedMime,
      buffer
    }
  };
}

export function validateAnnouncementApplicationInput(body: unknown): ValidationResult<{
  studentName: string;
  fatherName: string;
  phone: string;
  email: string;
  program: AllowedProgram;
  previousSchool: string;
  marksPercentage: string;
  message: string;
  studentPhotoUrl: string;
  studentPhotoUpload?: DecodedImageUpload;
}> {
  if (!isPlainObject(body)) {
    return { ok: false, status: 400, message: 'Invalid application payload.' };
  }

  const studentName = cleanString(body.studentName, 120);
  const fatherName = cleanString(body.fatherName, 120);
  const phone = cleanString(body.phone, 30);
  const email = cleanString(body.email, 160);
  const program = typeof body.program === 'string' ? body.program.trim() : '';
  const previousSchool = cleanString(body.previousSchool, 200);
  const rawMarks =
    typeof body.marksPercentage === 'number' && Number.isFinite(body.marksPercentage)
      ? String(body.marksPercentage)
      : cleanString(body.marksPercentage, 20).replace(/%$/, '').trim();
  const message = cleanMultilineText(body.message, 1500);
  const studentPhotoUrl =
    typeof body.studentPhotoUrl === 'string' ? body.studentPhotoUrl.trim() : '';

  if (studentName.length < 2) {
    return { ok: false, status: 400, message: 'Student name is required (at least 2 characters).' };
  }
  if (fatherName.length < 2) {
    return { ok: false, status: 400, message: 'Father name is required (at least 2 characters).' };
  }
  if (!phone || !isValidPhone(phone)) {
    return { ok: false, status: 400, message: 'A valid phone / WhatsApp number is required.' };
  }
  if (email && !isValidEmail(email)) {
    return { ok: false, status: 400, message: 'Please enter a valid email address.' };
  }
  if (!(ALLOWED_PROGRAMS as readonly string[]).includes(program)) {
    return {
      ok: false,
      status: 400,
      message: 'Program must be Pre-Medical, Pre-Engineering, or Computer Science.'
    };
  }
  if (previousSchool.length < 2) {
    return { ok: false, status: 400, message: 'Previous school name is required.' };
  }

  const numericMarks = Number(rawMarks);
  if (!rawMarks || !Number.isFinite(numericMarks) || numericMarks < 0 || numericMarks > 100) {
    return { ok: false, status: 400, message: 'Marks percentage must be a number between 0 and 100.' };
  }
  const marksPercentage = `${numericMarks}%`;

  if (studentPhotoUrl && (!isHttpUrl(studentPhotoUrl) || studentPhotoUrl.length > 1000)) {
    return { ok: false, status: 400, message: 'Student photo URL must be a valid http(s) URL.' };
  }

  let studentPhotoUpload: DecodedImageUpload | undefined;
  if (body.studentPhoto !== undefined && body.studentPhoto !== null) {
    const photoCheck = validateBase64ImageUpload(body.studentPhoto, 2 * 1024 * 1024);
    if (photoCheck.ok === false) {
      return photoCheck;
    }
    studentPhotoUpload = photoCheck.value;
  }

  return {
    ok: true,
    value: {
      studentName,
      fatherName,
      phone,
      email,
      program: program as AllowedProgram,
      previousSchool,
      marksPercentage,
      message,
      studentPhotoUrl,
      ...(studentPhotoUpload ? { studentPhotoUpload } : {})
    }
  };
}

export function validateApplicationStatus(
  body: unknown
): ValidationResult<AnnouncementApplicationStatus> {
  if (!isPlainObject(body) || typeof body.status !== 'string') {
    return {
      ok: false,
      status: 400,
      message: 'Status must be new, reviewed, accepted, or rejected.'
    };
  }
  const s = body.status.trim().toLowerCase();
  if (s !== 'new' && s !== 'reviewed' && s !== 'accepted' && s !== 'rejected') {
    return {
      ok: false,
      status: 400,
      message: 'Status must be new, reviewed, accepted, or rejected.'
    };
  }
  return { ok: true, value: s };
}
