import { GYAAN_SVG, MIRA_SVG, TARA_SVG } from './characterArt';

/**
 * The tutor's selectable characters (docs/features/ai-tutor-avatar). CLASSIC is the code-drawn
 * companion (components/TutorCompanion); the rest are brand-studio characters rendered from inlined
 * SVG via TutorSvgCharacter. A later pass can swap any `svg` for a true Lottie clip without touching
 * the screens, which all render through TutorAvatar. The chosen key lives on the server companion
 * profile (cross-device), unlike the device-local voice choice.
 */
export interface TutorCharacter {
  key: string;
  /** Shown in the picker. */
  name: string;
  /** Inlined SVG art for the SVG characters; absent for CLASSIC (the code-drawn companion). */
  svg?: string;
}

export const DEFAULT_CHARACTER = 'CLASSIC';

export const TUTOR_CHARACTERS: TutorCharacter[] = [
  { key: 'CLASSIC', name: 'Robo' },
  { key: 'GYAAN', name: 'Gyaan', svg: GYAAN_SVG },
  { key: 'MIRA', name: 'Mira', svg: MIRA_SVG },
  { key: 'TARA', name: 'Tara', svg: TARA_SVG },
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
