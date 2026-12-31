import {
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
  InquiryItem,
  InquiryStatus,
  Announcement,
  AnnouncementApplication,
  AnnouncementApplicationStatus,
  AnnouncementType
} from '../types';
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
} from '../data/defaults';

const API_BASE = '/api';

function getAuthHeader(): Record<string, string> {
  try {
    const token = localStorage.getItem('jcs_admin_token');
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

async function safeJson(res: Response): Promise<any | null> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

function nonEmptyArray<T>(value: unknown, fallback: T[]): T[] {
  return Array.isArray(value) && value.length > 0 ? (value as T[]) : fallback;
}

/* ==========================================================================
   PUBLIC API SERVICES (with bundled default fallbacks so UI is never empty)
   ========================================================================== */

export async function fetchCollegeInfo() {
  try {
    const res = await fetch(`${API_BASE}/college`);
    const json = await safeJson(res);
    if (res.ok && json?.success && json.data && Object.keys(json.data).length > 0) {
      return json;
    }
  } catch {
    // Fallback below
  }
  return { success: true, data: DEFAULT_COLLEGE };
}

function normalizeFacultyList(list: Teacher[]): Teacher[] {
  return list.map((member) => {
    if (member.subject && member.subject.trim()) {
      return member;
    }
    const fallback = DEFAULT_FACULTY.find(
      (d) =>
        d.id === member.id ||
        d.name.trim().toLowerCase() === (member.name || '').trim().toLowerCase()
    );
    return fallback ? { ...member, subject: fallback.subject } : member;
  });
}

export async function fetchFaculty(): Promise<Teacher[]> {
  try {
    const res = await fetch(`${API_BASE}/faculty`, { cache: 'no-store' });
    const json = await safeJson(res);
    if (res.ok && json?.success) {
      return normalizeFacultyList(nonEmptyArray<Teacher>(json.data, DEFAULT_FACULTY));
    }
  } catch {
    // Fallback below
  }
  return DEFAULT_FACULTY;
}

export async function fetchPrograms(): Promise<Program[]> {
  try {
    const res = await fetch(`${API_BASE}/programs`, { cache: 'no-store' });
    const json = await safeJson(res);
    if (res.ok && json?.success) {
      return nonEmptyArray<Program>(json.data, DEFAULT_PROGRAMS);
    }
  } catch {
    // Fallback below
  }
  return DEFAULT_PROGRAMS;
}

export async function fetchAdmissions(): Promise<AdmissionInfo> {
  try {
    const res = await fetch(`${API_BASE}/admissions`, { cache: 'no-store' });
    const json = await safeJson(res);
    if (res.ok && json?.success && json.data) {
      return json.data as AdmissionInfo;
    }
  } catch {
    // Fallback below
  }
  return DEFAULT_ADMISSIONS;
}

export async function fetchAbout(): Promise<AboutInfo> {
  try {
    const res = await fetch(`${API_BASE}/about`);
    const json = await safeJson(res);
    if (res.ok && json?.success && json.data && json.data.introduction) {
      return json.data as AboutInfo;
    }
  } catch {
    // Fallback below
  }
  return DEFAULT_ABOUT;
}

export async function fetchContact(): Promise<ContactInfo> {
  try {
    const res = await fetch(`${API_BASE}/contact`);
    const json = await safeJson(res);
    if (res.ok && json?.success && json.data && Object.keys(json.data).length > 0) {
      return json.data as ContactInfo;
    }
  } catch {
    // Fallback below
  }
  return DEFAULT_CONTACT;
}

export async function fetchNotifications(): Promise<NotificationItem[]> {
  try {
    const res = await fetch(`${API_BASE}/notifications`, { cache: 'no-store' });
    const json = await safeJson(res);
    if (res.ok && json?.success) {
      return nonEmptyArray<NotificationItem>(json.data, DEFAULT_NOTIFICATIONS);
    }
  } catch {
    // Fallback below
  }
  return DEFAULT_NOTIFICATIONS;
}

export async function fetchGallery(): Promise<GalleryItem[]> {
  try {
    const res = await fetch(`${API_BASE}/gallery`, { cache: 'no-store' });
    const json = await safeJson(res);
    if (res.ok && json?.success) {
      return nonEmptyArray<GalleryItem>(json.data, DEFAULT_GALLERY);
    }
  } catch {
    // Fallback below
  }
  return DEFAULT_GALLERY;
}

export async function fetchSettings(): Promise<CollegeSettings> {
  try {
    const res = await fetch(`${API_BASE}/settings`, { cache: 'no-store' });
    const json = await safeJson(res);
    if (res.ok && json?.success && json.data) {
      return json.data as CollegeSettings;
    }
  } catch {
    // Fallback below
  }
  return DEFAULT_SETTINGS;
}

export async function fetchStats(): Promise<CollegeStats> {
  try {
    const res = await fetch(`${API_BASE}/stats`, { cache: 'no-store' });
    const json = await safeJson(res);
    if (res.ok && json?.success && json.data) {
      return json.data as CollegeStats;
    }
  } catch {
    // Fallback below
  }
  return {
    collegeName: DEFAULT_SETTINGS.collegeName,
    established: DEFAULT_SETTINGS.established || DEFAULT_COLLEGE.established,
    programsCount: DEFAULT_PROGRAMS.length,
    activePrograms: DEFAULT_PROGRAMS.filter((p) => p.status !== 'inactive').length,
    facultyCount: DEFAULT_FACULTY.length,
    activeFaculty: DEFAULT_FACULTY.filter((f) => f.status !== 'disabled').length,
    noticesCount: DEFAULT_NOTIFICATIONS.length,
    activeNotices: DEFAULT_NOTIFICATIONS.filter((n) => n.status !== 'expired').length,
    galleryCount: DEFAULT_GALLERY.length,
    activeGallery: DEFAULT_GALLERY.filter((g) => g.status !== 'hidden').length,
    admissionsStatus: DEFAULT_ADMISSIONS.status,
    statsNote: DEFAULT_SETTINGS.statsNote || ''
  };
}

/* ==========================================================================
   AUTHENTICATION API SERVICES
   ========================================================================== */

export async function loginAdmin(username: string, password: string) {
  try {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const json = await safeJson(res);
    if (!json) {
      return { success: false, message: 'Server returned an unexpected response. Please try again.' };
    }
    if (json.success && json.token) {
      localStorage.setItem('jcs_admin_token', json.token);
      localStorage.setItem('jcs_admin_user', json.user?.username || username);
    }
    return json;
  } catch {
    return { success: false, message: 'Could not connect to the server. Please try again.' };
  }
}

export async function checkAdminSession() {
  let token: string | null = null;
  try {
    token = localStorage.getItem('jcs_admin_token');
  } catch {
    return { success: false };
  }
  if (!token) return { success: false };

  try {
    const res = await fetch(`${API_BASE}/auth/me`, {
      headers: getAuthHeader()
    });
    if (!res.ok) {
      logoutAdmin();
      return { success: false };
    }
    const json = await safeJson(res);
    if (!json?.success) {
      logoutAdmin();
      return { success: false };
    }
    return json;
  } catch {
    return { success: false };
  }
}

export function logoutAdmin() {
  try {
    localStorage.removeItem('jcs_admin_token');
    localStorage.removeItem('jcs_admin_user');
  } catch {
    // ignore storage errors
  }
}

export async function changeAdminPassword(currentPassword: string, newPassword: string, confirmPassword: string) {
  try {
    const res = await fetch(`${API_BASE}/admin/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeader()
      },
      body: JSON.stringify({ currentPassword, newPassword, confirmPassword })
    });
    const json = await safeJson(res);
    if (!json) {
      return { success: false, message: 'Server returned an unexpected response.' };
    }
    if (json.success && json.token) {
      localStorage.setItem('jcs_admin_token', json.token);
    }
    return json;
  } catch {
    return { success: false, message: 'Could not connect to the server.' };
  }
}

/* ==========================================================================
   ADMIN PROTECTED CRUD SERVICES (API-first with graceful fallbacks)
   ========================================================================== */

// Faculty
export async function adminGetFaculty(): Promise<Teacher[]> {
  try {
    const res = await fetch(`${API_BASE}/admin/faculty`, { headers: getAuthHeader(), cache: 'no-store' });
    const json = await safeJson(res);
    if (res.ok && json?.success) return nonEmptyArray<Teacher>(json.data, DEFAULT_FACULTY);
  } catch {
    // Fallback below
  }
  return DEFAULT_FACULTY;
}

export async function adminAddTeacher(teacherData: Partial<Teacher>) {
  try {
    const res = await fetch(`${API_BASE}/admin/faculty`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(teacherData)
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to save faculty member.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

export async function adminUpdateTeacher(id: string, teacherData: Partial<Teacher>) {
  try {
    const res = await fetch(`${API_BASE}/admin/faculty/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(teacherData)
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to update faculty member.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

export async function adminDeleteTeacher(id: string) {
  try {
    const res = await fetch(`${API_BASE}/admin/faculty/${id}`, {
      method: 'DELETE',
      headers: getAuthHeader()
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to delete faculty member.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

// Programs
export async function adminGetPrograms(): Promise<Program[]> {
  try {
    const res = await fetch(`${API_BASE}/admin/programs`, { headers: getAuthHeader(), cache: 'no-store' });
    const json = await safeJson(res);
    if (res.ok && json?.success) return nonEmptyArray<Program>(json.data, DEFAULT_PROGRAMS);
  } catch {
    // Fallback below
  }
  return DEFAULT_PROGRAMS;
}

export async function adminAddProgram(programData: Partial<Program>) {
  try {
    const res = await fetch(`${API_BASE}/admin/programs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(programData)
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to add program.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

export async function adminUpdateProgram(id: string, programData: Partial<Program>) {
  try {
    const res = await fetch(`${API_BASE}/admin/programs/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(programData)
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to update program.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

export async function adminDeleteProgram(id: string) {
  try {
    const res = await fetch(`${API_BASE}/admin/programs/${id}`, {
      method: 'DELETE',
      headers: getAuthHeader()
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to delete program.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

// Admissions
export async function adminGetAdmissions(): Promise<AdmissionInfo> {
  try {
    const res = await fetch(`${API_BASE}/admin/admissions`, { headers: getAuthHeader(), cache: 'no-store' });
    const json = await safeJson(res);
    if (res.ok && json?.success && json.data) return json.data as AdmissionInfo;
  } catch {
    // Fallback below
  }
  return DEFAULT_ADMISSIONS;
}

export async function adminUpdateAdmissions(admissionsData: Partial<AdmissionInfo>) {
  try {
    const res = await fetch(`${API_BASE}/admin/admissions`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(admissionsData)
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to update admissions.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

// About
export async function adminGetAbout(): Promise<AboutInfo> {
  try {
    const res = await fetch(`${API_BASE}/admin/about`, { headers: getAuthHeader(), cache: 'no-store' });
    const json = await safeJson(res);
    if (res.ok && json?.success && json.data) return json.data as AboutInfo;
  } catch {
    // Fallback below
  }
  return DEFAULT_ABOUT;
}

export async function adminUpdateAbout(aboutData: Partial<AboutInfo>) {
  try {
    const res = await fetch(`${API_BASE}/admin/about`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(aboutData)
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to update about info.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

// Contact
export async function adminGetContact(): Promise<ContactInfo> {
  try {
    const res = await fetch(`${API_BASE}/admin/contact`, { headers: getAuthHeader(), cache: 'no-store' });
    const json = await safeJson(res);
    if (res.ok && json?.success && json.data) return json.data as ContactInfo;
  } catch {
    // Fallback below
  }
  return DEFAULT_CONTACT;
}

export async function adminUpdateContact(contactData: Partial<ContactInfo>) {
  try {
    const res = await fetch(`${API_BASE}/admin/contact`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(contactData)
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to update contact info.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

// Notifications
export async function adminGetNotifications(): Promise<NotificationItem[]> {
  try {
    const res = await fetch(`${API_BASE}/admin/notifications`, { headers: getAuthHeader(), cache: 'no-store' });
    const json = await safeJson(res);
    if (res.ok && json?.success) return nonEmptyArray<NotificationItem>(json.data, DEFAULT_NOTIFICATIONS);
  } catch {
    // Fallback below
  }
  return DEFAULT_NOTIFICATIONS;
}

export async function adminAddNotification(notificationData: Partial<NotificationItem>) {
  try {
    const res = await fetch(`${API_BASE}/admin/notifications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(notificationData)
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to add notice.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

export async function adminUpdateNotification(id: string, notificationData: Partial<NotificationItem>) {
  try {
    const res = await fetch(`${API_BASE}/admin/notifications/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(notificationData)
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to update notice.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

export async function adminDeleteNotification(id: string) {
  try {
    const res = await fetch(`${API_BASE}/admin/notifications/${id}`, {
      method: 'DELETE',
      headers: getAuthHeader()
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to delete notice.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

// Gallery
export async function adminGetGallery(): Promise<GalleryItem[]> {
  try {
    const res = await fetch(`${API_BASE}/admin/gallery`, { headers: getAuthHeader(), cache: 'no-store' });
    const json = await safeJson(res);
    if (res.ok && json?.success && Array.isArray(json.data)) return json.data as GalleryItem[];
  } catch {
    // Fallback below
  }
  return DEFAULT_GALLERY;
}

export async function adminAddGalleryItem(galleryData: Partial<GalleryItem>) {
  try {
    const res = await fetch(`${API_BASE}/admin/gallery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(galleryData)
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to add gallery item.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

export async function adminUpdateGalleryItem(id: string, galleryData: Partial<GalleryItem>) {
  try {
    const res = await fetch(`${API_BASE}/admin/gallery/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(galleryData)
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to update gallery item.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

export async function adminDeleteGalleryItem(id: string) {
  try {
    const res = await fetch(`${API_BASE}/admin/gallery/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: getAuthHeader()
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to delete gallery item.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

export async function adminImportFacebookGallery(): Promise<{
  success: boolean;
  blocked?: boolean;
  imported?: number;
  skipped?: number;
  discovered?: number;
  total?: number;
  errors?: string[];
  message?: string;
}> {
  try {
    const res = await fetch(`${API_BASE}/admin/gallery/import-facebook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() }
    });
    return (await safeJson(res)) ?? { success: false, message: 'Facebook import failed.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

export async function adminImportGalleryFromUrl(payload: {
  url: string;
  title?: string;
  description?: string;
  category?: string;
  addToCarousel?: boolean;
}): Promise<{ success: boolean; message?: string; data?: GalleryItem; slide?: CarouselSlide }> {
  try {
    const res = await fetch(`${API_BASE}/admin/gallery/import-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(payload)
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to import photo from URL.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

export async function adminUploadGalleryPhoto(
  file: File,
  meta: {
    title?: string;
    description?: string;
    category?: string;
    addToCarousel?: boolean;
  }
): Promise<{ success: boolean; message?: string; data?: GalleryItem; slide?: CarouselSlide }> {
  try {
    const filePayload = await fileToBase64Payload(file);
    const res = await fetch(`${API_BASE}/admin/gallery/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify({
        ...filePayload,
        ...meta
      })
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to upload photo.' };
  } catch {
    return { success: false, message: 'Could not read or upload the selected image file.' };
  }
}

export async function adminReorderGallery(orderedIds: string[]) {
  try {
    const res = await fetch(`${API_BASE}/admin/gallery/reorder`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify({ orderedIds })
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to save gallery order.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

// Settings
export async function adminGetSettings(): Promise<CollegeSettings> {
  try {
    const res = await fetch(`${API_BASE}/admin/settings`, { headers: getAuthHeader(), cache: 'no-store' });
    const json = await safeJson(res);
    if (res.ok && json?.success && json.data) return json.data as CollegeSettings;
  } catch {
    // Fallback below
  }
  return DEFAULT_SETTINGS;
}

export async function adminUpdateSettings(settingsData: Partial<CollegeSettings>) {
  try {
    const res = await fetch(`${API_BASE}/admin/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(settingsData)
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to save settings.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

/* ==========================================================================
   CAROUSEL API SERVICE
   ========================================================================== */

export async function fetchCarousel(): Promise<CarouselSlide[]> {
  try {
    const res = await fetch(`${API_BASE}/carousel`, { cache: 'no-store' });
    const json = await safeJson(res);
    if (res.ok && json?.success) {
      return nonEmptyArray<CarouselSlide>(json.data, DEFAULT_CAROUSEL);
    }
  } catch {
    // Fallback below
  }
  return DEFAULT_CAROUSEL;
}

export async function adminGetCarousel(): Promise<CarouselSlide[]> {
  try {
    const res = await fetch(`${API_BASE}/admin/carousel`, { headers: getAuthHeader(), cache: 'no-store' });
    const json = await safeJson(res);
    if (res.ok && json?.success) return nonEmptyArray<CarouselSlide>(json.data, DEFAULT_CAROUSEL);
  } catch {
    // Fallback below
  }
  return DEFAULT_CAROUSEL;
}

export async function adminAddCarouselSlide(slideData: Partial<CarouselSlide>) {
  try {
    const res = await fetch(`${API_BASE}/admin/carousel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(slideData)
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to add slide.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

export async function adminUpdateCarouselSlide(id: string, slideData: Partial<CarouselSlide>) {
  try {
    const res = await fetch(`${API_BASE}/admin/carousel/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(slideData)
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to update slide.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

export async function adminDeleteCarouselSlide(id: string) {
  try {
    const res = await fetch(`${API_BASE}/admin/carousel/${id}`, {
      method: 'DELETE',
      headers: getAuthHeader()
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to delete slide.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

export async function submitInquiry(payload: {
  name: string;
  phone?: string;
  email?: string;
  program?: string;
  subject?: string;
  message: string;
  source?: 'contact' | 'admissions';
}): Promise<{ success: boolean; message?: string }> {
  try {
    const res = await fetch(`${API_BASE}/inquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const json = await safeJson(res);
    if (json) return json;
    return {
      success: false,
      message: 'Unable to submit right now. Please contact the college office directly.'
    };
  } catch {
    return {
      success: false,
      message: 'Unable to reach the server. Please try again or contact the college by phone.'
    };
  }
}

export async function submitAdmissionInquiry(payload: {
  name: string;
  phone?: string;
  email?: string;
  program?: string;
  subject?: string;
  message: string;
}): Promise<{ success: boolean; message?: string }> {
  try {
    const res = await fetch(`${API_BASE}/admissions/inquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const json = await safeJson(res);
    if (json) return json;
    return {
      success: false,
      message: 'Unable to submit right now. Please contact the college office directly.'
    };
  } catch {
    return {
      success: false,
      message: 'Unable to reach the server. Please try again or contact the college by phone.'
    };
  }
}

export async function submitContactMessage(payload: {
  name: string;
  phone?: string;
  email?: string;
  subject?: string;
  message: string;
}): Promise<{ success: boolean; message?: string }> {
  try {
    const res = await fetch(`${API_BASE}/contact/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const json = await safeJson(res);
    if (json) return json;
    return {
      success: false,
      message: 'Unable to send message right now. Please contact the college office directly.'
    };
  } catch {
    return {
      success: false,
      message: 'Unable to reach the server. Please try again or contact the college by phone.'
    };
  }
}

export async function adminGetStats(): Promise<CollegeStats | null> {
  try {
    const res = await fetch(`${API_BASE}/admin/stats`, { headers: getAuthHeader(), cache: 'no-store' });
    const json = await safeJson(res);
    if (res.ok && json?.success && json.data) return json.data as CollegeStats;
  } catch {
    // Fallback below
  }
  return null;
}

export async function adminGetInquiries(): Promise<InquiryItem[]> {
  try {
    const res = await fetch(`${API_BASE}/admin/inquiries`, { headers: getAuthHeader(), cache: 'no-store' });
    const json = await safeJson(res);
    if (res.ok && json?.success && Array.isArray(json.data)) return json.data;
  } catch {
    // Fallback below
  }
  return [];
}

export async function adminGetAdmissionsInquiries(): Promise<InquiryItem[]> {
  try {
    const res = await fetch(`${API_BASE}/admin/admissions-inquiries`, { headers: getAuthHeader(), cache: 'no-store' });
    const json = await safeJson(res);
    if (res.ok && json?.success && Array.isArray(json.data)) return json.data;
  } catch {
    // Fallback below
  }
  return [];
}

export async function adminGetContactMessages(): Promise<InquiryItem[]> {
  try {
    const res = await fetch(`${API_BASE}/admin/contact-messages`, { headers: getAuthHeader(), cache: 'no-store' });
    const json = await safeJson(res);
    if (res.ok && json?.success && Array.isArray(json.data)) return json.data;
  } catch {
    // Fallback below
  }
  return [];
}

export async function adminUpdateInquiryStatus(
  id: string,
  status: InquiryStatus,
  source?: 'admissions' | 'contact'
) {
  const path =
    source === 'contact'
      ? `/admin/contact-messages/${id}`
      : source === 'admissions'
        ? `/admin/admissions-inquiries/${id}`
        : `/admin/inquiries/${id}`;
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify({ status })
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to update status.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

export async function adminDeleteInquiry(id: string) {
  try {
    const res = await fetch(`${API_BASE}/admin/inquiries/${id}`, {
      method: 'DELETE',
      headers: getAuthHeader()
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to delete inquiry.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

export async function adminDeleteContactMessage(id: string) {
  try {
    const res = await fetch(`${API_BASE}/admin/contact-messages/${id}`, {
      method: 'DELETE',
      headers: getAuthHeader()
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to delete message.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

export async function translateUrduToEnglish(
  text: string
): Promise<{ success: boolean; translatedText?: string; message?: string; engine?: string }> {
  try {
    const res = await fetch(`${API_BASE}/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text })
    });
    const json = await safeJson(res);
    return json ?? { success: false, message: 'Translation returned an unexpected response.' };
  } catch {
    return {
      success: false,
      message: 'Unable to reach the translation service.'
    };
  }
}

/* ==========================================================================
   ADMISSIONS & SCHOLARSHIP ANNOUNCEMENTS API SERVICES
   ========================================================================== */

export async function fileToBase64Payload(file: File): Promise<{
  filename: string;
  contentType: string;
  dataBase64: string;
}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      const dataBase64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      resolve({
        filename: file.name,
        contentType: file.type || 'image/jpeg',
        dataBase64
      });
    };
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

export async function fetchAnnouncements(params?: {
  status?: 'open' | 'closed';
  type?: AnnouncementType;
  homepage?: boolean;
}): Promise<Announcement[]> {
  try {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.type) qs.set('type', params.type);
    if (params?.homepage) qs.set('homepage', 'true');
    const query = qs.toString();
    const res = await fetch(`${API_BASE}/announcements${query ? `?${query}` : ''}`, {
      cache: 'no-store'
    });
    const json = await safeJson(res);
    if (res.ok && json?.success && Array.isArray(json.data)) {
      return json.data as Announcement[];
    }
  } catch {
    // Public announcements must never show fake fallback items
  }
  return [];
}

export async function fetchAnnouncementById(id: string): Promise<Announcement | null> {
  try {
    const res = await fetch(`${API_BASE}/announcements/${encodeURIComponent(id)}`, {
      cache: 'no-store'
    });
    const json = await safeJson(res);
    if (res.ok && json?.success && json.data) {
      return json.data as Announcement;
    }
  } catch {
    // ignore
  }
  return null;
}

export async function applyToAnnouncement(
  id: string,
  payload: {
    studentName: string;
    fatherName: string;
    phone: string;
    email?: string;
    program: string;
    previousSchool: string;
    marksPercentage: string | number;
    message?: string;
    studentPhotoUrl?: string;
    studentPhoto?: {
      filename: string;
      contentType: string;
      dataBase64: string;
    };
  }
): Promise<{ success: boolean; message?: string; data?: AnnouncementApplication }> {
  try {
    const res = await fetch(`${API_BASE}/announcements/${encodeURIComponent(id)}/apply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const json = await safeJson(res);
    if (json) return json;
    return {
      success: false,
      message: 'Unable to submit application right now. Please try again.'
    };
  } catch {
    return {
      success: false,
      message: 'Unable to reach the server. Please check your connection and try again.'
    };
  }
}

export async function adminGetAnnouncements(): Promise<Announcement[]> {
  try {
    const res = await fetch(`${API_BASE}/admin/announcements`, {
      headers: getAuthHeader(),
      cache: 'no-store'
    });
    const json = await safeJson(res);
    if (res.ok && json?.success && Array.isArray(json.data)) {
      return json.data as Announcement[];
    }
  } catch {
    // return empty array — never seed fake announcements
  }
  return [];
}

export async function adminCreateAnnouncement(data: Partial<Announcement>) {
  try {
    const res = await fetch(`${API_BASE}/admin/announcements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(data)
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to create announcement.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

export async function adminUpdateAnnouncement(id: string, data: Partial<Announcement>) {
  try {
    const res = await fetch(`${API_BASE}/admin/announcements/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(data)
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to update announcement.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

export async function adminDeleteAnnouncement(id: string) {
  try {
    const res = await fetch(`${API_BASE}/admin/announcements/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: getAuthHeader()
    });
    return (await safeJson(res)) ?? { success: false, message: 'Failed to delete announcement.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

export async function adminUploadAnnouncementImage(file: File): Promise<{
  success: boolean;
  url?: string;
  message?: string;
}> {
  try {
    const payload = await fileToBase64Payload(file);
    const res = await fetch(`${API_BASE}/admin/uploads/announcement-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(payload)
    });
    const json = await safeJson(res);
    if (res.ok && json?.success && json?.data?.url) {
      return { success: true, url: json.data.url as string };
    }
    return {
      success: false,
      message: json?.message || json?.error || 'Image upload failed. You can also paste an image URL.'
    };
  } catch {
    return {
      success: false,
      message: 'Could not upload image. Please check file size/format or paste an image URL.'
    };
  }
}

export async function adminGetAnnouncementApplications(filters?: {
  announcementId?: string;
  status?: AnnouncementApplicationStatus | '';
  q?: string;
}): Promise<AnnouncementApplication[]> {
  try {
    const qs = new URLSearchParams();
    if (filters?.announcementId) qs.set('announcementId', filters.announcementId);
    if (filters?.status) qs.set('status', filters.status);
    if (filters?.q && filters.q.trim()) qs.set('q', filters.q.trim());
    const query = qs.toString();
    const res = await fetch(
      `${API_BASE}/admin/announcement-applications${query ? `?${query}` : ''}`,
      { headers: getAuthHeader(), cache: 'no-store' }
    );
    const json = await safeJson(res);
    if (res.ok && json?.success && Array.isArray(json.data)) {
      return json.data as AnnouncementApplication[];
    }
  } catch {
    // ignore
  }
  return [];
}

export async function adminUpdateApplicationStatus(
  id: string,
  status: AnnouncementApplicationStatus
) {
  try {
    const res = await fetch(
      `${API_BASE}/admin/announcement-applications/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
        body: JSON.stringify({ status })
      }
    );
    return (await safeJson(res)) ?? { success: false, message: 'Failed to update application status.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

export async function adminDeleteApplication(id: string) {
  try {
    const res = await fetch(
      `${API_BASE}/admin/announcement-applications/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
        headers: getAuthHeader()
      }
    );
    return (await safeJson(res)) ?? { success: false, message: 'Failed to delete application.' };
  } catch {
    return { success: false, message: 'Unable to reach the server.' };
  }
}

