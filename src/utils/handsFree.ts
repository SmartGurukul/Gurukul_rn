import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

/**
 * Hands-free (the tutor listens on its own once it finishes speaking) is a single preference shared
 * by the live session and the companion chat, per school, so a student who turns it on in one place
 * finds it on in the other. The web build has no mic metering, so it is never offered there.
 */
export const HANDS_FREE_SUPPORTED = Platform.OS !== 'web';

const handsFreeKey = (schoolId: string) => `tutor.handsFree:${schoolId}`;

/**
 * The stored preference as true/false, or null when the student has never set it (so each screen
 * keeps its own default). Returns false when hands-free isn't supported; never throws.
 */
export async function readHandsFree(schoolId: string): Promise<boolean | null> {
  if (!HANDS_FREE_SUPPORTED) return false;
  try {
    const raw = await AsyncStorage.getItem(handsFreeKey(schoolId));
    return raw === null ? null : raw === '1';
  } catch {
    return null;
  }
}

/** Remembers the preference; a storage failure just means it isn't remembered. */
export function writeHandsFree(schoolId: string, on: boolean): void {
  try {
    AsyncStorage.setItem(handsFreeKey(schoolId), on ? '1' : '0').catch(() => {});
  } catch {
    /* storage unavailable */
  }
}
