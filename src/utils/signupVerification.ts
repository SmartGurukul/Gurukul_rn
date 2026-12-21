import { ApiError } from '../api/client';

/**
 * The proof POST /schools/signup/otp/verify hands back. Verifying spends the code, so the app keeps
 * this and reuses it if registering fails (say, a school with that name already exists) instead of
 * re-verifying a code the server has already used up - which only ever says "Invalid or expired OTP".
 */
export interface SignupVerification {
  phone: string;
  signupToken: string;
  /** ISO instant from the server. */
  expiresAt: string;
}

/** Treat the token as gone this long before it really expires, so it isn't spent in flight. */
export const SIGNUP_TOKEN_MARGIN_MS = 30_000;

/** The token to register with for `phone`, or null when there is none that is still good. */
export function usableSignupToken(verification: SignupVerification | null, phone: string, now: number): string | null {
  if (!verification || verification.phone !== phone) return null;
  const expires = Date.parse(verification.expiresAt);
  if (Number.isNaN(expires) || expires - SIGNUP_TOKEN_MARGIN_MS <= now) return null;
  return verification.signupToken;
}

/**
 * Whether a registration failure means the token itself is no longer accepted (already used,
 * expired, or for another number), so the next try must verify a fresh code. Any other failure
 * (duplicate school, validation, network) leaves the token good: the server rolls back its use.
 */
export function signupTokenRejected(error: unknown): boolean {
  if (!(error instanceof ApiError) || error.status !== 400) return false;
  // SchoolSignupOtpService.consumeVerification's two refusals.
  return /verify your mobile number first|verification has expired/i.test(error.message);
}
