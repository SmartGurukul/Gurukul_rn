import type { TutorCompanionLook } from '../../api/types';
import { TutorCompanion, type CompanionState } from '../TutorCompanion';
import { resolveCharacter } from './characters';

/**
 * The tutor's avatar, chosen by `character` (docs/features/ai-tutor-avatar). This is the single seam
 * every screen renders the avatar through, so the five animated states stay a stable prop API while
 * the underlying art changes. Phase 1 has only the code-drawn CLASSIC character; phase 2 adds Lottie
 * characters keyed here, with CLASSIC as the fallback — so screens never change again.
 */
interface Props {
  /** Character key from the companion profile; unknown/missing falls back to CLASSIC. */
  character?: string | null;
  state: CompanionState;
  size: number;
  /** CLASSIC palette; ignored by characters that carry their own colours. */
  look?: TutorCompanionLook;
}

export function TutorAvatar({ character, state, size, look = 'VIOLET' }: Props) {
  const key = resolveCharacter(character);
  switch (key) {
    case 'CLASSIC':
    default:
      return <TutorCompanion state={state} size={size} look={look} />;
  }
}

export type { CompanionState };
