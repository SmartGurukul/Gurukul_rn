import type { TutorCompanionLook } from '../../api/types';
import { TutorCompanion, type CompanionState } from '../TutorCompanion';
import { characterFor } from './characters';
import { TutorSvgCharacter } from './TutorSvgCharacter';

/**
 * The tutor's avatar, chosen by `character` (docs/features/ai-tutor-avatar). This is the single seam
 * every screen renders the avatar through, so the five animated states stay a stable prop API while
 * the underlying art changes. CLASSIC is the code-drawn companion; the brand-studio characters render
 * from inlined SVG. Unknown/missing keys fall back to CLASSIC, so screens never change again.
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
  const resolved = characterFor(character);
  if (resolved.svg) {
    return <TutorSvgCharacter svg={resolved.svg} state={state} size={size} />;
  }
  return <TutorCompanion state={state} size={size} look={look} />;
}

export type { CompanionState };
