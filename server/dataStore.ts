import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';

// In-memory fallback cache for serverless environments
const inMemoryCache = new Map<string, any>();

/**
 * Determine the active storage directory (supporting /tmp for Vercel/serverless environments)
 */
function getDataDir(): string {
  const standardDir = path.join(process.cwd(), 'server', 'data');
  const tmpDir = path.join('/tmp', 'jcs_data');

  // Check if we are running in Vercel or AWS Lambda read-only filesystem
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    try {
      if (!fs.existsSync(tmpDir)) {
        fs.mkdirSync(tmpDir, { recursive: true });
        const backupDir = path.join(tmpDir, 'backups');
        fs.mkdirSync(backupDir, { recursive: true });

        // Copy bundled initial seed files from standardDir to tmpDir
        if (fs.existsSync(standardDir)) {
          const files = fs.readdirSync(standardDir);
          for (const file of files) {
            const srcPath = path.join(standardDir, file);
            if (fs.statSync(srcPath).isFile() && file.endsWith('.json')) {
              const destPath = path.join(tmpDir, file);
              if (!fs.existsSync(destPath)) {
                fs.copyFileSync(srcPath, destPath);
              }
            }
          }
        }
      }
      return tmpDir;
    } catch (err) {
      console.warn('[JSON Store] Using fallback directory due to:', err);
      return tmpDir;
    }
  }

  // Standard environment (Local / Container / VPS)
  try {
    if (!fs.existsSync(standardDir)) {
      fs.mkdirSync(standardDir, { recursive: true });
    }
    const backupDir = path.join(standardDir, 'backups');
    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true });
    }
    return standardDir;
  } catch {
    // If standardDir fails (e.g. read-only filesystem), fallback to /tmp
    try {
      if (!fs.existsSync(tmpDir)) {
        fs.mkdirSync(tmpDir, { recursive: true });
      }
      return tmpDir;
    } catch {
      return standardDir;
    }
  }
}

/**
 * Safely read JSON file with default fallback
 */
export function readJsonFile<T>(filename: string, defaultValue: T): T {
  const dataDir = getDataDir();
  const filePath = path.join(dataDir, filename);

  try {
    if (!fs.existsSync(filePath)) {
      if (inMemoryCache.has(filename)) {
        return inMemoryCache.get(filename) as T;
      }
      writeJsonFile(filename, defaultValue);
      return defaultValue;
    }
    const content = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(content) as T;
    inMemoryCache.set(filename, parsed);
    return parsed;
  } catch (error) {
    console.error(`[JSON Store] Error reading ${filename}:`, error);

    // Attempt to restore from backup if available
    const backupPath = path.join(dataDir, 'backups', `${filename}.bak`);
    if (fs.existsSync(backupPath)) {
      try {
        const backupContent = fs.readFileSync(backupPath, 'utf-8');
        console.log(`[JSON Store] Restored ${filename} from backup.`);
        const restored = JSON.parse(backupContent) as T;
        inMemoryCache.set(filename, restored);
        return restored;
      } catch (e) {
        console.error(`[JSON Store] Failed to restore ${filename} from backup:`, e);
      }
    }
    return (inMemoryCache.get(filename) as T) ?? defaultValue;
  }
}

/**
 * Safely and atomically write JSON file with automatic backup
 */
export function writeJsonFile<T>(filename: string, data: T): boolean {
  // Always update in-memory cache immediately
  inMemoryCache.set(filename, data);

  const dataDir = getDataDir();
  const backupDir = path.join(dataDir, 'backups');
  const filePath = path.join(dataDir, filename);
  const tempPath = path.join(dataDir, `${filename}.${Date.now()}.${Math.random().toString(36).substring(2, 7)}.tmp`);
  const backupPath = path.join(backupDir, `${filename}.bak`);

  try {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true });
    }

    const jsonString = JSON.stringify(data, null, 2);

    // Write to temporary file first
    fs.writeFileSync(tempPath, jsonString, 'utf-8');

    // Create backup of current file if it exists
    if (fs.existsSync(filePath)) {
      try {
        fs.copyFileSync(filePath, backupPath);
      } catch {
        // Backup copy failure is non-fatal
      }
    }

    // Atomic rename
    fs.renameSync(tempPath, filePath);
    return true;
  } catch (error) {
    console.error(`[JSON Store] Error writing ${filename}:`, error);
    if (fs.existsSync(tempPath)) {
      try {
        fs.unlinkSync(tempPath);
      } catch {
        // ignore cleanup error
      }
    }
    // Preserve in-memory state even in read-only filesystems
    return true;
  }
}

/**
 * Initialize default JSON seed data if not present
 */
export async function initializeSeedData() {
  const dataDir = getDataDir();

  // 1. admin.json - keep existing passwordHash untouched when updating legacy username
  const adminFile = path.join(dataDir, 'admin.json');
  if (!fs.existsSync(adminFile)) {
    const initialPassword = process.env.ADMIN_INITIAL_PASSWORD || '';
    const passwordHash = initialPassword ? await bcrypt.hash(initialPassword, 10) : '';
    const jwtSecret = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
    writeJsonFile('admin.json', {
      username: 'admin',
      passwordHash,
      jwtSecret
    });
  } else {
    const currentAdmin = readJsonFile<{ username: string; passwordHash: string; jwtSecret?: string }>('admin.json', {
      username: 'admin',
      passwordHash: '',
      jwtSecret: ''
    });
    if (currentAdmin.username === 'jamal' || currentAdmin.username === 'jcsmayar') {
      writeJsonFile('admin.json', {
        ...currentAdmin,
        username: 'admin'
      });
    }
  }

  // 2. college.json
  const collegeDefault = {
    name: "Jamal College of Sciences, Mayar",
    tagline: "Pre-Medical, Pre-Engineering & Computer Science",
    address: "Mayar, Dir Lower, Khyber Pakhtunkhwa, Pakistan",
    phone: "+92 345 9001234",
    email: "info@jamalcollege.edu.pk",
    facebook: "https://www.facebook.com/JCSmayar/",
    established: "2015"
  };
  readJsonFile('college.json', collegeDefault);

  // 3. faculty.json (5 named faculty members, no images, no invented credentials)
  const defaultFaculty = [
    {
      id: "teacher-001",
      name: "Director Syed Jamal",
      photo: "",
      subject: "Director",
      designation: "Director",
      qualification: "",
      experience: "",
      age: "",
      address: "",
      biography: "",
      status: "active"
    },
    {
      id: "teacher-002",
      name: "Azam",
      photo: "",
      subject: "English",
      designation: "Faculty Member",
      qualification: "",
      experience: "",
      age: "",
      address: "",
      biography: "",
      status: "active"
    },
    {
      id: "teacher-003",
      name: "Ishfaq Ahmad",
      photo: "",
      subject: "Computer Science",
      designation: "Faculty Member",
      qualification: "",
      experience: "",
      age: "",
      address: "",
      biography: "",
      status: "active"
    },
    {
      id: "teacher-004",
      name: "Kalim ur Rahman",
      photo: "",
      subject: "Physics",
      designation: "Faculty Member",
      qualification: "",
      experience: "",
      age: "",
      address: "",
      biography: "",
      status: "active"
    },
    {
      id: "teacher-005",
      name: "Kalimullah",
      photo: "",
      subject: "Maths",
      designation: "Faculty Member",
      qualification: "",
      experience: "",
      age: "",
      address: "",
      biography: "",
      status: "active"
    }
  ];
  readJsonFile('faculty.json', defaultFaculty);

  // 4. programs.json (ONLY 3 programs)
  const defaultPrograms = [
    {
      id: "prog-001",
      name: "Pre-Medical",
      description: "An intermediate science program centered on biology, chemistry, and physics. It provides a structured academic foundation for students planning further studies in medical, dental, pharmacy, and life-science fields.",
      subjects: ["Biology", "Chemistry", "Physics", "English", "Urdu", "Islamic Studies / Pakistan Studies"],
      whoIsItFor: "Students who completed Matriculation with Science and want to study biological and health-related disciplines after intermediate college.",
      eligibility: "Matriculation (SSC) with Science subjects",
      duration: "2 Years (Part-I & Part-II)",
      status: "active"
    },
    {
      id: "prog-002",
      name: "Pre-Engineering",
      description: "An intermediate science program focused on mathematics, physics, and chemistry. It builds analytical problem-solving and quantitative reasoning needed for engineering and physical-science degree programs.",
      subjects: ["Mathematics", "Physics", "Chemistry", "English", "Urdu", "Islamic Studies / Pakistan Studies"],
      whoIsItFor: "Students who completed Matriculation with Science and enjoy mathematics, mechanics, and technical problem solving.",
      eligibility: "Matriculation (SSC) with Science subjects",
      duration: "2 Years (Part-I & Part-II)",
      status: "active"
    },
    {
      id: "prog-003",
      name: "Computer Science",
      description: "An intermediate computing program combining computer science fundamentals with mathematics and physics. Students learn core computing concepts, programming logic, and analytical methods relevant to modern software and IT studies.",
      subjects: ["Computer Science", "Mathematics", "Physics", "English", "Urdu", "Islamic Studies / Pakistan Studies"],
      whoIsItFor: "Students interested in programming, computing concepts, information technology, and related undergraduate degrees.",
      eligibility: "Matriculation (SSC) with Science or Computer Science",
      duration: "2 Years (Part-I & Part-II)",
      status: "active"
    }
  ];
  readJsonFile('programs.json', defaultPrograms);

  // 5. admissions.json
  const defaultAdmissions = {
    status: "open",
    announcement: "Admissions Open for Session 2026-2027 in Pre-Medical, Pre-Engineering, and Computer Science.",
    availablePrograms: [
      "Pre-Medical",
      "Pre-Engineering",
      "Computer Science"
    ],
    instructions: "1. Collect the admission prospectus and form from the college office in Mayar, or submit an admission inquiry below.\n2. Complete the form with accurate student and guardian details.\n3. Attach attested copies of the required documents listed on this page along with recent passport-size photographs.\n4. Submit the completed file at the college office before the closing date and follow the notice board for updates.",
    requiredDocuments: [
      "Matriculation DMC (Detailed Marks Certificate) - 3 Attested Copies",
      "Character Certificate from School Last Attended - Original + 2 Copies",
      "Father/Guardian's CNIC Copy - 2 Copies",
      "Candidate CNIC or Form-B - 2 Copies",
      "Passport Size Recent Photographs - 4 Copies (Blue Background)",
      "Migration Certificate (if transferring from another education board)"
    ],
    importantDates: [
      { event: "Admission Form Issuance Starts", date: "10 August 2026" },
      { event: "Last Date for Form Submission", date: "31 August 2026" },
      { event: "First Merit List Display", date: "02 September 2026" },
      { event: "Fee Submission & Interview", date: "03 - 07 September 2026" },
      { event: "Commencement of Classes", date: "10 September 2026" }
    ],
    eligibilityInfo: "Candidates who have passed the SSC (Matriculation) examination may apply for Pre-Medical, Pre-Engineering, or Computer Science. Please confirm current subject and marks requirements with the college office.",
    contactPhone: "+92 345 9001234",
    contactEmail: "admissions@jamalcollege.edu.pk"
  };
  readJsonFile('admissions.json', defaultAdmissions);

  // 6. about.json
  const defaultAbout = {
    collegeName: "Jamal College of Sciences, Mayar",
    introduction: "Jamal College of Sciences, Mayar serves intermediate students in Mayar, Dir Lower, offering focused academic study in Pre-Medical, Pre-Engineering, and Computer Science.",
    mission: "To provide clear, structured intermediate science education in Mayar and nearby areas, helping students build strong foundations in their chosen subjects.",
    vision: "To maintain a disciplined and supportive college environment where students can grow in knowledge, curiosity, and personal responsibility.",
    history: "Located on Main Road in Mayar, Dir Lower, Jamal College of Sciences brings intermediate science and computing programs closer to local students and families.",
    educationalEnvironment: "Classes focus on core coursework in science, mathematics, computing, and languages within a calm, organized campus setting with regular classroom assessments.",
    teachingPhilosophy: "We emphasize understanding core concepts, steady study habits, and open classroom discussion so students can progress confidently through their intermediate studies."
  };
  readJsonFile('about.json', defaultAbout);

  // 7. contact.json
  const defaultContact = {
    collegeName: "Jamal College of Science, Mayar",
    email: {
      enabled: true,
      address: "info@jamalcollege.edu.pk",
      displayText: "info@jamalcollege.edu.pk",
      defaultSubject: "Admission Inquiry - Jamal College of Science",
      defaultMessage: "Respected Administration, I would like to inquire about admissions at Jamal College of Science, Mayar."
    },
    phone: {
      enabled: true,
      number: "+923459001234",
      displayText: "+92 345 9001234"
    },
    whatsapp: {
      enabled: true,
      number: "923459001234",
      displayNumber: "+92 345 9001234",
      message: "Hello Jamal College of Science, I want information regarding admissions and courses."
    },
    floatingWhatsapp: {
      enabled: true,
      buttonText: "Contact on WhatsApp",
      number: "923459001234",
      message: "Hello Jamal College of Science, Mayar! I need assistance regarding admissions.",
      position: "bottom-right"
    },
    address: {
      enabled: true,
      text: "Jamal College of Science, Main Road, Mayar, Dir Lower, Khyber Pakhtunkhwa, Pakistan"
    },
    map: {
      enabled: true,
      latitude: "34.7333",
      longitude: "71.9500",
      googleMapsUrl: "https://maps.google.com/?q=Mayar+Dir+Lower+Pakistan"
    },
    socialMedia: {
      facebook: { enabled: true, url: "https://www.facebook.com/JCSmayar/" },
      instagram: { enabled: true, url: "https://www.instagram.com/JCSmayar/" },
      youtube: { enabled: false, url: "" },
      linkedin: { enabled: false, url: "" }
    },
    officeHours: "Monday to Saturday: 08:00 AM - 02:00 PM",
    admissionContact: "+92 345 9001234 / +92 333 9876543"
  };
  readJsonFile('contact.json', defaultContact);

  // 8. notifications.json
  const defaultNotifications = [
    {
      id: "notif-001",
      title: "Admissions Open - Session 2026-2027",
      message: "Admissions are currently open for Pre-Medical, Pre-Engineering, and Computer Science at Jamal College of Sciences, Mayar.",
      status: "active",
      date: "2026-08-08",
      priority: "high",
      showAsPopup: true
    },
    {
      id: "notif-002",
      title: "Entry Test Coaching Classes",
      message: "Special MDCAT & ETEA preparation classes starting for 2nd year F.Sc students.",
      status: "active",
      date: "2026-08-01",
      priority: "medium",
      showAsPopup: false
    }
  ];
  readJsonFile('notifications.json', defaultNotifications);

  // 9. gallery.json
  const defaultGallery = [
    {
      id: "gal-001",
      title: "College Science Exhibition & Lab Session",
      description: "Students demonstrating physics and chemistry experiments in our modern college laboratory.",
      imageUrl: "https://images.unsplash.com/photo-1532094349884-543bc11b234d?auto=format&fit=crop&w=800&q=80",
      status: "active",
      category: "Labs & Science",
      date: "2026-05-15"
    },
    {
      id: "gal-002",
      title: "Annual Prize Distribution Ceremony",
      description: "Recognizing high-achieving students of BISE Malakand board examinations.",
      imageUrl: "https://images.unsplash.com/photo-1523580494863-6f3031224c94?auto=format&fit=crop&w=800&q=80",
      status: "active",
      category: "Events",
      date: "2026-04-10"
    },
    {
      id: "gal-003",
      title: "Computer Science IT Workshop",
      description: "ICS students working on modern computer software and coding exercises.",
      imageUrl: "https://images.unsplash.com/photo-1531482615713-2afd69097998?auto=format&fit=crop&w=800&q=80",
      status: "active",
      category: "Computer Lab",
      date: "2026-03-22"
    }
  ];
  readJsonFile('gallery.json', defaultGallery);

  // 10. settings.json
  const defaultSettings = {
    collegeName: "Jamal College of Sciences, Mayar",
    logoUrl: "/logo.svg",
    websiteTitle: "Jamal College of Sciences, Mayar",
    description: "Official portal for Jamal College of Sciences, Mayar, Dir Lower.",
    popupEnabled: true,
    popupDelay: 3000,
    popupMessage: "Welcome to Jamal College of Sciences portal. Admissions for Session 2026-2027 are currently open!",
    theme: "blue-gold"
  };
  readJsonFile('settings.json', defaultSettings);

  // 11. carousel.json (do NOT overwrite existing carousel.json!)
  const defaultCarousel = [
    {
      id: "slide-001",
      title: "Jamal College of Sciences, Mayar",
      subtitle: "Intermediate programs in Pre-Medical, Pre-Engineering, and Computer Science",
      imageUrl: "/images/jamal_college_1.jpg",
      badge: "Session 2026-2027",
      status: "active",
      order: 1
    },
    {
      id: "slide-002",
      title: "Campus Community",
      subtitle: "Students and faculty at Jamal College of Sciences, Mayar",
      imageUrl: "/images/jamal_college_2.jpg",
      badge: "Campus Life",
      status: "active",
      order: 2
    }
  ];
  readJsonFile('carousel.json', defaultCarousel);

  // 12. inquiries.json
  readJsonFile('inquiries.json', []);
}
