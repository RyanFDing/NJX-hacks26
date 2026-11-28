/**
 * Normalise a phone number to E.164. US numbers may be typed in any common format.
 * Returns null for anything that is not a plausible number.
 * shortcut: assumes +1 for 10-digit numbers (US only, G9 says English/US first); use
 * libphonenumber if GuardLine ever serves other countries.
 */
export function normalizeNumber(input: string | null | undefined): string | null {
  if (!input) return null;
  const trimmed = String(input).trim();
  const digits = trimmed.replace(/\D/g, '');
  if (trimmed.startsWith('+')) {
    // North American numbers are exactly +1 and 10 digits; other countries 8 to 15 digits in total.
    if (digits.startsWith('1')) return digits.length === 11 ? `+${digits}` : null;
    return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  }
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  return null;
}

/** For display and logs: keep only the last 4 digits. */
export function maskNumber(n: string | null | undefined): string {
  if (!n) return 'unknown';
  return n.length > 4 ? `…${n.slice(-4)}` : n;
}
