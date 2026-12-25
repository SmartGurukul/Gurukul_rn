import { DEFAULT_CHARACTER, resolveCharacter, TUTOR_CHARACTERS } from '../components/tutor/characters';

describe('tutor characters', () => {
  it('has CLASSIC as the default and a known character', () => {
    expect(DEFAULT_CHARACTER).toBe('CLASSIC');
    expect(TUTOR_CHARACTERS.some((c) => c.key === 'CLASSIC')).toBe(true);
  });

  it('resolves a known key to itself', () => {
    expect(resolveCharacter('CLASSIC')).toBe('CLASSIC');
  });

  it('falls back to the default for unknown, null or missing keys', () => {
    expect(resolveCharacter('LOTTIE_FOX')).toBe('CLASSIC'); // not shipped yet
    expect(resolveCharacter(null)).toBe('CLASSIC');
    expect(resolveCharacter(undefined)).toBe('CLASSIC');
    expect(resolveCharacter('')).toBe('CLASSIC');
  });
});
