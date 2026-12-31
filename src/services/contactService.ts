import { ContactInfo } from '../types';
import { DEFAULT_CONTACT } from '../data/defaults';

const API_BASE = '/api';

/**
 * Fetch public contact info from Express backend JSON store
 */
export async function getContactInfo(): Promise<ContactInfo | null> {
  try {
    const res = await fetch(`${API_BASE}/contact`);
    const json = await res.json();
    return res.ok && json?.success && json.data ? json.data : DEFAULT_CONTACT;
  } catch {
    return DEFAULT_CONTACT;
  }
}

/**
 * Helper to check if WhatsApp is enabled and valid
 */
export function isWhatsAppEnabled(contact: ContactInfo | null): boolean {
  if (!contact) return false;
  const wa = contact.whatsapp;
  if (!wa) return false;
  return wa.enabled !== false && Boolean(wa.number);
}

/**
 * Helper to check if Email is enabled and valid
 */
export function isEmailEnabled(contact: ContactInfo | null): boolean {
  if (!contact) return false;
  const em = contact.email;
  if (!em) return false;
  return em.enabled !== false && Boolean(em.address);
}

/**
 * Helper to check if Phone is enabled and valid
 */
export function isPhoneEnabled(contact: ContactInfo | null): boolean {
  if (!contact) return false;
  const ph = contact.phone;
  if (!ph) return false;
  return ph.enabled !== false && Boolean(ph.number);
}
