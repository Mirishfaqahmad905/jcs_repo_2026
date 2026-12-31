import fs from 'fs';
import path from 'path';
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
  DEFAULT_CAROUSEL,
  DEFAULT_INQUIRIES
} from '../src/data/defaults.js';
import { DEFAULT_ADMIN } from './defaultAdmin.js';

// In-memory cache used across warm serverless invocations and as a fallback when fs is read-only
const inMemoryCache = new Map<string, unknown>();

export function isServerlessEnv(): boolean {
  return Boolean(
    process.env.VERCEL ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.LAMBDA_TASK_ROOT
  );
}

function cloneValue<T>(value: T): T {
  try {
    return structuredClone(value);
  } catch {
    return JSON.parse(JSON.stringify(value)) as T;
  }
}

function getBundledDefault<T>(filename: string, fallback: T): T {
  switch (filename) {
    case 'admin.json':
      return cloneValue(DEFAULT_ADMIN) as unknown as T;
    case 'college.json':
      return cloneValue(DEFAULT_COLLEGE) as unknown as T;
    case 'faculty.json':
      return cloneValue(DEFAULT_FACULTY) as unknown as T;
    case 'programs.json':
      return cloneValue(DEFAULT_PROGRAMS) as unknown as T;
    case 'admissions.json':
      return cloneValue(DEFAULT_ADMISSIONS) as unknown as T;
    case 'about.json':
      return cloneValue(DEFAULT_ABOUT) as unknown as T;
    case 'contact.json':
      return cloneValue(DEFAULT_CONTACT) as unknown as T;
    case 'notifications.json':
      return cloneValue(DEFAULT_NOTIFICATIONS) as unknown as T;
    case 'gallery.json':
      return cloneValue(DEFAULT_GALLERY) as unknown as T;
    case 'settings.json':
      return cloneValue(DEFAULT_SETTINGS) as unknown as T;
    case 'carousel.json':
      return cloneValue(DEFAULT_CAROUSEL) as unknown as T;
    case 'inquiries.json':
      return cloneValue(DEFAULT_INQUIRIES) as unknown as T;
    default:
      return cloneValue(fallback);
  }
}

function getStandardDir(): string {
  return path.join(process.cwd(), 'server', 'data');
}

function getTmpDir(): string {
  return path.join('/tmp', 'jcs_data');
}

/**
 * Safely read JSON file with zero filesystem writes on serverless.
 * Fallback order on serverless: in-memory cache -> /tmp/jcs_data -> bundled server/data -> TS defaults.
 */
export function readJsonFile<T>(filename: string, defaultValue: T): T {
  if (isServerlessEnv()) {
    if (inMemoryCache.has(filename)) {
      return cloneValue(inMemoryCache.get(filename) as T);
    }

    const candidates = [
      path.join(getTmpDir(), filename),
      path.join(getStandardDir(), filename)
    ];

    for (const filePath of candidates) {
      try {
        if (fs.existsSync(filePath)) {
          const content = fs.readFileSync(filePath, 'utf-8');
          const parsed = JSON.parse(content) as T;
          if (parsed !== null && parsed !== undefined) {
            inMemoryCache.set(filename, cloneValue(parsed));
            return cloneValue(parsed);
          }
        }
      } catch {
        // Ignore read/parse errors and continue to next fallback
      }
    }

    const bundled = getBundledDefault<T>(filename, defaultValue);
    inMemoryCache.set(filename, cloneValue(bundled));
    return cloneValue(bundled);
  }

  // Standard local/container environment: disk-backed JSON with backup recovery
  const dataDir = getStandardDir();
  const filePath = path.join(dataDir, filename);

  try {
    if (!fs.existsSync(filePath)) {
      if (inMemoryCache.has(filename)) {
        return cloneValue(inMemoryCache.get(filename) as T);
      }
      const initial = getBundledDefault<T>(filename, defaultValue);
      writeJsonFile(filename, initial);
      return cloneValue(initial);
    }
    const content = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(content) as T;
    inMemoryCache.set(filename, cloneValue(parsed));
    return cloneValue(parsed);
  } catch (error) {
    console.error(`[JSON Store] Error reading ${filename}:`, error);

    const backupPath = path.join(dataDir, 'backups', `${filename}.bak`);
    if (fs.existsSync(backupPath)) {
      try {
        const backupContent = fs.readFileSync(backupPath, 'utf-8');
        const restored = JSON.parse(backupContent) as T;
        inMemoryCache.set(filename, cloneValue(restored));
        return cloneValue(restored);
      } catch (e) {
        console.error(`[JSON Store] Failed to restore ${filename} from backup:`, e);
      }
    }

    if (inMemoryCache.has(filename)) {
      return cloneValue(inMemoryCache.get(filename) as T);
    }
    return getBundledDefault<T>(filename, defaultValue);
  }
}

/**
 * Safely and atomically write JSON file.
 * On serverless, updates in-memory cache immediately and writes to /tmp best-effort without throwing.
 */
export function writeJsonFile<T>(filename: string, data: T): boolean {
  inMemoryCache.set(filename, cloneValue(data));

  const targetDir = isServerlessEnv() ? getTmpDir() : getStandardDir();
  const backupDir = path.join(targetDir, 'backups');
  const filePath = path.join(targetDir, filename);
  const tempPath = path.join(
    targetDir,
    `${filename}.${Date.now()}.${Math.random().toString(36).substring(2, 7)}.tmp`
  );
  const backupPath = path.join(backupDir, `${filename}.bak`);

  try {
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }
    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true });
    }

    const jsonString = JSON.stringify(data, null, 2);
    fs.writeFileSync(tempPath, jsonString, 'utf-8');

    if (fs.existsSync(filePath)) {
      try {
        fs.copyFileSync(filePath, backupPath);
      } catch {
        // Backup copy failure is non-fatal
      }
    }

    fs.renameSync(tempPath, filePath);
    return true;
  } catch (error) {
    if (!isServerlessEnv()) {
      console.error(`[JSON Store] Error writing ${filename}:`, error);
    }
    try {
      if (fs.existsSync(tempPath)) {
        fs.unlinkSync(tempPath);
      }
    } catch {
      // ignore cleanup error
    }
    // Preserve in-memory state even in read-only filesystems
    return true;
  }
}

/**
 * Initialize default JSON seed files in local (non-serverless) environments only.
 * Completely skipped on Vercel/Lambda so module import has zero filesystem side effects.
 */
export async function initializeSeedData(): Promise<void> {
  if (isServerlessEnv()) {
    return;
  }

  const dataDir = getStandardDir();
  try {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
  } catch {
    return;
  }

  const adminFile = path.join(dataDir, 'admin.json');
  if (!fs.existsSync(adminFile)) {
    writeJsonFile('admin.json', DEFAULT_ADMIN);
  } else {
    const currentAdmin = readJsonFile('admin.json', DEFAULT_ADMIN);
    if (currentAdmin.username === 'jamal' || currentAdmin.username === 'jcsmayar') {
      writeJsonFile('admin.json', {
        ...currentAdmin,
        username: 'admin'
      });
    }
  }

  readJsonFile('college.json', DEFAULT_COLLEGE);
  readJsonFile('faculty.json', DEFAULT_FACULTY);
  readJsonFile('programs.json', DEFAULT_PROGRAMS);
  readJsonFile('admissions.json', DEFAULT_ADMISSIONS);
  readJsonFile('about.json', DEFAULT_ABOUT);
  readJsonFile('contact.json', DEFAULT_CONTACT);
  readJsonFile('notifications.json', DEFAULT_NOTIFICATIONS);
  readJsonFile('gallery.json', DEFAULT_GALLERY);
  readJsonFile('settings.json', DEFAULT_SETTINGS);
  readJsonFile('carousel.json', DEFAULT_CAROUSEL);
  readJsonFile('inquiries.json', DEFAULT_INQUIRIES);
}
