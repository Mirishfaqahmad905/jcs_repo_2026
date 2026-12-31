export interface Teacher {
  id: string;
  name: string;
  photo?: string;
  subject: string;
  designation?: string;
  qualification?: string;
  experience?: string;
  age?: string;
  address?: string;
  biography?: string;
  status: 'active' | 'disabled';
}

export interface Program {
  id: string;
  name: string;
  description: string;
  subjects?: string[];
  whoIsItFor?: string;
  eligibility: string;
  duration: string;
  status: 'active' | 'inactive';
}

export interface AdmissionDate {
  event: string;
  date: string;
}

export interface AdmissionInfo {
  status: 'open' | 'closed';
  announcement: string;
  availablePrograms: string[];
  instructions: string;
  requiredDocuments: string[];
  importantDates: AdmissionDate[];
  eligibilityInfo: string;
  contactPhone: string;
  contactEmail: string;
}

export interface AboutInfo {
  collegeName: string;
  introduction: string;
  mission: string;
  vision: string;
  history: string;
  educationalEnvironment: string;
  teachingPhilosophy: string;
}

export interface EmailConfig {
  enabled: boolean;
  address: string;
  displayText: string;
  defaultSubject: string;
  defaultMessage: string;
}

export interface PhoneConfig {
  enabled: boolean;
  number: string;
  displayText: string;
}

export interface WhatsAppConfig {
  enabled: boolean;
  number: string;
  displayNumber: string;
  message: string;
}

export interface FloatingWhatsAppConfig {
  enabled: boolean;
  buttonText: string;
  number: string;
  message: string;
  position: string;
}

export interface AddressConfig {
  enabled: boolean;
  text: string;
}

export interface MapConfig {
  enabled: boolean;
  latitude: string;
  longitude: string;
  googleMapsUrl: string;
}

export interface SocialMediaLink {
  enabled: boolean;
  url: string;
}

export interface SocialMediaConfig {
  facebook: SocialMediaLink;
  instagram: SocialMediaLink;
  youtube: SocialMediaLink;
  linkedin: SocialMediaLink;
}

export interface ContactInfo {
  collegeName: string;
  email: EmailConfig;
  phone: PhoneConfig;
  whatsapp: WhatsAppConfig;
  floatingWhatsapp: FloatingWhatsAppConfig;
  address: AddressConfig;
  map: MapConfig;
  socialMedia: SocialMediaConfig;
  officeHours: string;
  admissionContact: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  status: 'active' | 'expired';
  date: string;
  priority: 'high' | 'medium' | 'low';
  showAsPopup: boolean;
}

export interface GalleryItem {
  id: string;
  title: string;
  description: string;
  imageUrl: string;
  status: 'active' | 'hidden';
  category: string;
  date: string;
  source?: string;
  order?: number;
  facebookPhotoId?: string;
  addToCarousel?: boolean;
}

export interface CollegeSettings {
  collegeName: string;
  logoUrl: string;
  websiteTitle: string;
  description: string;
  established?: string;
  statsNote?: string;
  popupEnabled: boolean;
  popupDelay: number;
  popupMessage: string;
  theme: string;
}

export interface CollegeStats {
  collegeName: string;
  established: string;
  programsCount: number;
  activePrograms: number;
  facultyCount: number;
  activeFaculty: number;
  noticesCount: number;
  activeNotices: number;
  galleryCount: number;
  activeGallery: number;
  admissionsStatus: 'open' | 'closed';
  statsNote?: string;
  inquiriesCount?: number;
  unreadInquiriesCount?: number;
  contactMessagesCount?: number;
  unreadContactMessagesCount?: number;
  storageMode?: 'blob' | 'fallback';
}

export interface CollegeInfo {
  name: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  facebook: string;
  established: string;
}

export interface CarouselSlide {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  badge: string;
  status: 'active' | 'hidden';
  order: number;
  source?: string;
  facebookPhotoId?: string;
  galleryId?: string;
}

export type InquiryStatus = 'new' | 'read' | 'resolved';

export interface InquiryItem {
  id: string;
  name: string;
  phone: string;
  email: string;
  program: string;
  subject: string;
  message: string;
  source: 'contact' | 'admissions';
  status?: InquiryStatus;
  createdAt: string;
  updatedAt?: string;
}

export type AnnouncementType = 'admission' | 'scholarship';
export type AnnouncementStatus = 'open' | 'closed';
export type AcceptedDocumentType = 'pdf' | 'jpg' | 'jpeg' | 'png';
export type ApplicationDocumentStatus = 'pending' | 'verified' | 'missing' | 'rejected';

export interface DocumentRequirement {
  id: string;
  label: string;
  required: boolean;
  acceptedTypes: AcceptedDocumentType[];
  maxSizeMB: number;
  helpText: string;
  order: number;
}

export interface ApplicationDocumentMetadata {
  id: string;
  applicationId: string;
  announcementId: string;
  studentName: string;
  requirementId: string;
  documentType: string;
  label: string;
  originalFileName: string;
  storedFileName: string;
  pathname?: string;
  gridFsId?: string;
  storageBackend: 'mongodb' | 'blob' | 'local';
  mimeType: string;
  sizeBefore: number;
  sizeAfter: number;
  compressionRatio: number;
  compressionMethod: 'sharp-jpeg' | 'sharp-webp' | 'sharp-png' | 'pdf-lib' | 'original';
  compressionSkipped?: string;
  uploadDate: string;
  status: ApplicationDocumentStatus;
}

export interface Announcement {
  id: string;
  title: string;
  type: AnnouncementType;
  description: string;
  imageUrl: string;
  startDate: string;
  lastDate: string;
  eligibility: string;
  requiredDocuments: string;
  documentRequirements?: DocumentRequirement[];
  amount: string;
  applyLink: string;
  useBuiltInForm: boolean;
  status: AnnouncementStatus;
  visible: boolean;
  showOnHomepage: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
  isOpen?: boolean;
  daysLeft?: number | null;
}

export type AnnouncementApplicationStatus = 'new' | 'reviewed' | 'accepted' | 'rejected';

export interface AnnouncementApplication {
  id: string;
  announcementId: string;
  announcementTitle: string;
  announcementType?: AnnouncementType;
  studentName: string;
  fatherName: string;
  phone: string;
  email: string;
  program: 'Pre-Medical' | 'Pre-Engineering' | 'Computer Science';
  previousSchool: string;
  marksPercentage: string;
  message: string;
  studentPhotoUrl: string;
  documents?: ApplicationDocumentMetadata[];
  status: AnnouncementApplicationStatus;
  createdAt: string;
  updatedAt?: string;
}
