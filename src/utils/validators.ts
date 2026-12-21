import { normalizePhone } from './phoneLogin';

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export function isValidPhone(value: string): boolean {
  return /^[6-9]\d{9}$/.test(value.trim());
}

/**
 * The mobile as the server stores it: ten plain digits. Spaces, dashes and a +91 / 0 prefix are
 * dropped (the same rule as the phone login, utils/phoneLogin), so " 98765 43210" or
 * "+91 98765-43210" is saved as "9876543210" - the string a parent's OTP login is matched against.
 * Validate the result with {@link isValidPhone} and send the result, never the raw text.
 */
export function cleanPhone(value: string): string {
  return normalizePhone(value);
}

/** Shortest password an admin may set for a student or staff login (the backend enforces the same). */
export const MIN_PASSWORD_LENGTH = 8;

export function isLongEnoughPassword(value: string): boolean {
  return value.length >= MIN_PASSWORD_LENGTH;
}

export function isValidPincode(value: string): boolean {
  return /^\d{6}$/.test(value.trim());
}

export function isValidUpiId(value: string): boolean {
  return /^[\w.-]+@[\w.-]+$/.test(value.trim());
}

export function isValidBankAccount(value: string): boolean {
  return /^\d{9,18}$/.test(value.trim());
}

export function isValidIfsc(value: string): boolean {
  return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(value.trim().toUpperCase());
}

export function isPositiveNumber(value: string): boolean {
  return value.trim() !== '' && Number(value) > 0;
}

export function isNonNegativeNumber(value: string): boolean {
  return value.trim() !== '' && Number(value) >= 0;
}

export function isNotBefore(laterDate: string, earlierDate: string): boolean {
  if (!laterDate || !earlierDate) return true;
  return laterDate >= earlierDate;
}
