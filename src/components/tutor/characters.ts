/**
 * The tutor's selectable characters (docs/features/ai-tutor-avatar). Phase 1 ships only CLASSIC —
 * the code-drawn companion (components/TutorCompanion) — behind the TutorAvatar seam. Phase 2 adds
 * bespoke Lottie characters here (each with its five state animations) with CLASSIC as the fallback,
 * and moves the student's choice onto the server companion profile.
 */
export interface TutorCharacter {
  key: string;
  /** Shown in the picker. */
  name: string;
}

export const DEFAULT_CHARACTER = 'CLASSIC';

export const TUTOR_CHARACTERS: TutorCharacter[] = [{ key: 'CLASSIC', name: 'Classic' }];

/** Falls back to CLASSIC for an unknown or missing key, so older/newer data never renders nothing. */
export function resolveCharacter(key: string | null | undefined): string {
  return key && TUTOR_CHARACTERS.some((c) => c.key === key) ? key : DEFAULT_CHARACTER;
}
