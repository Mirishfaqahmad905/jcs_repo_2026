import type {
  Teacher,
  Program,
  AdmissionInfo,
  AboutInfo,
  ContactInfo,
  NotificationItem,
  GalleryItem,
  CollegeSettings,
  CollegeInfo,
  CarouselSlide,
  InquiryItem,
  Announcement,
  AnnouncementApplication
} from '../types.js';

export const DEFAULT_COLLEGE: CollegeInfo = {
  name: 'Jamal College of Sciences, Mayar',
  tagline: 'Pre-Medical, Pre-Engineering & Computer Science',
  address: 'Mayar, Dir Lower, Khyber Pakhtunkhwa, Pakistan',
  phone: '+92 345 9001234',
  email: 'info@jamalcollege.edu.pk',
  facebook: 'https://www.facebook.com/JCSmayar/',
  established: '2015'
};

export const DEFAULT_FACULTY: Teacher[] = [
  {
    id: 'teacher-001',
    name: 'Director Syed Jamal',
    photo: '',
    subject: 'Director',
    designation: 'Director',
    qualification: '',
    experience: '',
    age: '',
    address: '',
    biography: '',
    status: 'active'
  },
  {
    id: 'teacher-002',
    name: 'Azam',
    photo: '',
    subject: 'English',
    designation: 'Faculty Member',
    qualification: '',
    experience: '',
    age: '',
    address: '',
    biography: '',
    status: 'active'
  },
  {
    id: 'teacher-003',
    name: 'Ishfaq Ahmad',
    photo: '',
    subject: 'Computer Science',
    designation: 'Faculty Member',
    qualification: '',
    experience: '',
    age: '',
    address: '',
    biography: '',
    status: 'active'
  },
  {
    id: 'teacher-004',
    name: 'Kalim ur Rahman',
    photo: '',
    subject: 'Physics',
    designation: 'Faculty Member',
    qualification: '',
    experience: '',
    age: '',
    address: '',
    biography: '',
    status: 'active'
  },
  {
    id: 'teacher-005',
    name: 'Kalimullah',
    photo: '',
    subject: 'Maths',
    designation: 'Faculty Member',
    qualification: '',
    experience: '',
    age: '',
    address: '',
    biography: '',
    status: 'active'
  }
];

export const DEFAULT_PROGRAMS: Program[] = [
  {
    id: 'prog-001',
    name: 'Pre-Medical',
    description:
      'An intermediate science program centered on biology, chemistry, and physics. It provides a structured academic foundation for students planning further studies in medical, dental, pharmacy, and life-science fields.',
    subjects: ['Biology', 'Chemistry', 'Physics', 'English', 'Urdu', 'Islamic Studies / Pakistan Studies'],
    whoIsItFor:
      'Students who completed Matriculation with Science and want to study biological and health-related disciplines after intermediate college.',
    eligibility: 'Matriculation (SSC) with Science subjects',
    duration: '2 Years (Part-I & Part-II)',
    status: 'active'
  },
  {
    id: 'prog-002',
    name: 'Pre-Engineering',
    description:
      'An intermediate science program focused on mathematics, physics, and chemistry. It builds analytical problem-solving and quantitative reasoning needed for engineering and physical-science degree programs.',
    subjects: ['Mathematics', 'Physics', 'Chemistry', 'English', 'Urdu', 'Islamic Studies / Pakistan Studies'],
    whoIsItFor:
      'Students who completed Matriculation with Science and enjoy mathematics, mechanics, and technical problem solving.',
    eligibility: 'Matriculation (SSC) with Science subjects',
    duration: '2 Years (Part-I & Part-II)',
    status: 'active'
  },
  {
    id: 'prog-003',
    name: 'Computer Science',
    description:
      'An intermediate computing program combining computer science fundamentals with mathematics and physics. Students learn core computing concepts, programming logic, and analytical methods relevant to modern software and IT studies.',
    subjects: ['Computer Science', 'Mathematics', 'Physics', 'English', 'Urdu', 'Islamic Studies / Pakistan Studies'],
    whoIsItFor:
      'Students interested in programming, computing concepts, information technology, and related undergraduate degrees.',
    eligibility: 'Matriculation (SSC) with Science or Computer Science',
    duration: '2 Years (Part-I & Part-II)',
    status: 'active'
  }
];

export const DEFAULT_ADMISSIONS: AdmissionInfo = {
  status: 'open',
  announcement: 'Admissions Open for Session 2026-2027 in Pre-Medical, Pre-Engineering, and Computer Science.',
  availablePrograms: ['Pre-Medical', 'Pre-Engineering', 'Computer Science'],
  instructions:
    '1. Collect the admission prospectus and form from the college office in Mayar, or submit an admission inquiry below.\n2. Complete the form with accurate student and guardian details.\n3. Attach attested copies of the required documents listed on this page along with recent passport-size photographs.\n4. Submit the completed file at the college office before the closing date and follow the notice board for updates.',
  requiredDocuments: [
    'Matriculation DMC (Detailed Marks Certificate) - 3 Attested Copies',
    'Character Certificate from School Last Attended - Original + 2 Copies',
    "Father/Guardian's CNIC Copy - 2 Copies",
    'Candidate CNIC or Form-B - 2 Copies',
    'Passport Size Recent Photographs - 4 Copies (Blue Background)',
    'Migration Certificate (if transferring from another education board)'
  ],
  importantDates: [
    { event: 'Admission Form Issuance Starts', date: '10 August 2026' },
    { event: 'Last Date for Form Submission', date: '31 August 2026' },
    { event: 'First Merit List Display', date: '02 September 2026' },
    { event: 'Fee Submission & Interview', date: '03 - 07 September 2026' },
    { event: 'Commencement of Classes', date: '10 September 2026' }
  ],
  eligibilityInfo:
    'Candidates who have passed the SSC (Matriculation) examination may apply for Pre-Medical, Pre-Engineering, or Computer Science. Please confirm current subject and marks requirements with the college office.',
  contactPhone: '+92 345 9001234',
  contactEmail: 'admissions@jamalcollege.edu.pk'
};

export const DEFAULT_ABOUT: AboutInfo = {
  collegeName: 'Jamal College of Sciences, Mayar',
  introduction:
    'Jamal College of Sciences, Mayar serves intermediate students in Mayar, Dir Lower, offering focused academic study in Pre-Medical, Pre-Engineering, and Computer Science.',
  mission:
    'To provide clear, structured intermediate science education in Mayar and nearby areas, helping students build strong foundations in their chosen subjects.',
  vision:
    'To maintain a disciplined and supportive college environment where students can grow in knowledge, curiosity, and personal responsibility.',
  history:
    'Located on Main Road in Mayar, Dir Lower, Jamal College of Sciences brings intermediate science and computing programs closer to local students and families.',
  educationalEnvironment:
    'Classes focus on core coursework in science, mathematics, computing, and languages within a calm, organized campus setting with regular classroom assessments.',
  teachingPhilosophy:
    'We emphasize understanding core concepts, steady study habits, and open classroom discussion so students can progress confidently through their intermediate studies.'
};

export const DEFAULT_CONTACT: ContactInfo = {
  collegeName: 'Jamal College of Science, Mayar',
  email: {
    enabled: true,
    address: 'info@jamalcollege.edu.pk',
    displayText: 'info@jamalcollege.edu.pk',
    defaultSubject: 'Admission Inquiry - Jamal College of Science',
    defaultMessage: 'Respected Administration, I would like to inquire about admissions at Jamal College of Science, Mayar.'
  },
  phone: {
    enabled: true,
    number: '+923459001234',
    displayText: '+92 345 9001234'
  },
  whatsapp: {
    enabled: true,
    number: '923459001234',
    displayNumber: '+92 345 9001234',
    message: 'Hello Jamal College of Science, I want information regarding admissions and courses.'
  },
  floatingWhatsapp: {
    enabled: true,
    buttonText: 'Contact on WhatsApp',
    number: '923459001234',
    message: 'Hello Jamal College of Science, Mayar! I need assistance regarding admissions.',
    position: 'bottom-right'
  },
  address: {
    enabled: true,
    text: 'Jamal College of Science, Main Road, Mayar, Dir Lower, Khyber Pakhtunkhwa, Pakistan'
  },
  map: {
    enabled: true,
    latitude: '34.7333',
    longitude: '71.9500',
    googleMapsUrl: 'https://maps.google.com/?q=Mayar+Dir+Lower+Pakistan'
  },
  socialMedia: {
    facebook: { enabled: true, url: 'https://www.facebook.com/JCSmayar/' },
    instagram: { enabled: true, url: 'https://www.instagram.com/JCSmayar/' },
    youtube: { enabled: false, url: '' },
    linkedin: { enabled: false, url: '' }
  },
  officeHours: 'Monday to Saturday: 08:00 AM - 02:00 PM',
  admissionContact: '+92 345 9001234 / +92 333 9876543'
};

export const DEFAULT_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'notif-001',
    title: 'Admissions Open - Session 2026-2027',
    message:
      'Admissions are currently open for Pre-Medical, Pre-Engineering, and Computer Science at Jamal College of Sciences, Mayar.',
    status: 'active',
    date: '2026-08-08',
    priority: 'high',
    showAsPopup: true
  },
  {
    id: 'notif-002',
    title: 'Entry Test Coaching Classes',
    message: 'Special MDCAT & ETEA preparation classes starting for 2nd year F.Sc students.',
    status: 'active',
    date: '2026-08-01',
    priority: 'medium',
    showAsPopup: false
  }
];

export const DEFAULT_GALLERY: GalleryItem[] = [
  {
    id: 'gal-001',
    title: 'College Science Exhibition & Lab Session',
    description: 'Students demonstrating physics and chemistry experiments in our modern college laboratory.',
    imageUrl: 'https://images.unsplash.com/photo-1532094349884-543bc11b234d?auto=format&fit=crop&w=800&q=80',
    status: 'active',
    category: 'Labs & Science',
    date: '2026-05-15'
  },
  {
    id: 'gal-002',
    title: 'Annual Prize Distribution Ceremony',
    description: 'Recognizing high-achieving students of BISE Malakand board examinations.',
    imageUrl: 'https://images.unsplash.com/photo-1523580494863-6f3031224c94?auto=format&fit=crop&w=800&q=80',
    status: 'active',
    category: 'Events',
    date: '2026-04-10'
  },
  {
    id: 'gal-003',
    title: 'Computer Science IT Workshop',
    description: 'ICS students working on modern computer software and coding exercises.',
    imageUrl: 'https://images.unsplash.com/photo-1531482615713-2afd69097998?auto=format&fit=crop&w=800&q=80',
    status: 'active',
    category: 'Computer Lab',
    date: '2026-03-22'
  }
];

export const DEFAULT_SETTINGS: CollegeSettings = {
  collegeName: 'Jamal College of Sciences, Mayar',
  logoUrl: '/logo.svg',
  websiteTitle: 'Jamal College of Sciences, Mayar',
  description: 'Official portal for Jamal College of Sciences, Mayar Dir Lower.',
  established: '2015',
  statsNote: '',
  popupEnabled: true,
  popupDelay: 3000,
  popupMessage:
    'Welcome to the official portal of Jamal College of Sciences, Mayar. Admissions are open for the current academic session!',
  theme: 'blue-gold'
};

export const DEFAULT_CAROUSEL: CarouselSlide[] = [
  {
    id: 'slide-001',
    title: 'Jamal College of Sciences, Mayar',
    subtitle: 'Intermediate programs in Pre-Medical, Pre-Engineering, and Computer Science',
    imageUrl: '/images/jamal_college_1.jpg',
    badge: 'Session 2026-2027',
    status: 'active',
    order: 1
  },
  {
    id: 'slide-002',
    title: 'Campus Community',
    subtitle: 'Students and faculty at Jamal College of Sciences, Mayar',
    imageUrl: '/images/jamal_college_2.jpg',
    badge: 'Campus Life',
    status: 'active',
    order: 2
  }
];

export const DEFAULT_INQUIRIES: InquiryItem[] = [];
export const DEFAULT_ANNOUNCEMENTS: Announcement[] = [];
export const DEFAULT_ANNOUNCEMENT_APPLICATIONS: AnnouncementApplication[] = [];
