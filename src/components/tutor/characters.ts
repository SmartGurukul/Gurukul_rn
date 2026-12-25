import { Gyaan } from './characters/Gyaan';
import { Mira } from './characters/Mira';
import { Tara } from './characters/Tara';
import type { CharacterComponent } from './RiggedCharacter';

/**
 * The tutor's selectable characters (docs/features/ai-tutor-avatar). CLASSIC is the code-drawn
 * companion (components/TutorCompanion); the rest are rigged react-native-svg characters whose parts
 * (eyes, mouth, body, wings) animate from shared drivers (components/tutor/characterMotion). The chosen
 * key lives on the server companion profile (cross-device), unlike the device-local voice choice. A
 * later pass can swap a Component for a hand-animated Lottie clip without touching the screens, which
 * all render through TutorAvatar.
 */
export interface TutorCharacter {
  key: string;
  /** Shown in the picker. */
  name: string;
  /** The rigged renderer for the SVG characters; absent for CLASSIC (the code-drawn companion). */
  Component?: CharacterComponent;
}

export const DEFAULT_CHARACTER = 'CLASSIC';

export const TUTOR_CHARACTERS: TutorCharacter[] = [
  { key: 'CLASSIC', name: 'Robo' },
  { key: 'GYAAN', name: 'Gyaan', Component: Gyaan },
  { key: 'MIRA', name: 'Mira', Component: Mira },
  { key: 'TARA', name: 'Tara', Component: Tara },
];

const BY_KEY = new Map(TUTOR_CHARACTERS.map((c) => [c.key, c]));

/** Falls back to CLASSIC for an unknown or missing key, so older/newer data never renders nothing. */
export function resolveCharacter(key: string | null | undefined): string {
  return key && BY_KEY.has(key) ? key : DEFAULT_CHARACTER;
}

/** The character for a key, or the CLASSIC entry as a fallback. */
export function characterFor(key: string | null | undefined): TutorCharacter {
  return BY_KEY.get(resolveCharacter(key)) ?? TUTOR_CHARACTERS[0];
}
