import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Speech from 'expo-speech';
import { Platform } from 'react-native';

/**
 * The student's chosen device voice for the tutor. Device voices are specific to one phone (an
 * identifier from one device does not exist on another), so the choice is stored locally per device,
 * never on the server companion profile. The tutor reads English and Hindi lines, so only those
 * voices are offered. An in-memory cache lets the synchronous speak path read the choice without
 * awaiting storage.
 */
export interface TutorVoice {
  identifier: string;
  name: string;
  language: string;
}

const KEY = 'tutor.voice';
/** Web has no device-voice catalogue worth offering; keep the picker to native. */
export const TUTOR_VOICE_SUPPORTED = Platform.OS !== 'web';

let cache: TutorVoice | null = null;
let loaded = false;

/** Device voices for the languages the tutor speaks (English + Hindi), de-duped and sorted. */
export async function listTutorVoices(): Promise<TutorVoice[]> {
  try {
    const all = await Speech.getAvailableVoicesAsync();
    const seen = new Set<string>();
    const out: TutorVoice[] = [];
    for (const v of all) {
      if (!/^(en|hi)/i.test(v.language)) continue;
      if (seen.has(v.identifier)) continue;
      seen.add(v.identifier);
      out.push({ identifier: v.identifier, name: v.name || v.identifier, language: v.language });
    }
    out.sort((a, b) => a.language.localeCompare(b.language) || a.name.localeCompare(b.name));
    return out;
  } catch {
    return [];
  }
}

/** Loads the saved voice into the in-memory cache; safe to call repeatedly. */
export async function loadTutorVoiceCache(): Promise<TutorVoice | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    cache = raw ? (JSON.parse(raw) as TutorVoice) : null;
  } catch {
    cache = null;
  }
  loaded = true;
  return cache;
}

/** The saved voice, from the cache once loaded, else from storage. */
export async function readTutorVoice(): Promise<TutorVoice | null> {
  if (loaded) return cache;
  return loadTutorVoiceCache();
}

/** Remembers the choice (null clears it to the device default) and updates the cache at once. */
export function writeTutorVoice(voice: TutorVoice | null): void {
  cache = voice;
  loaded = true;
  try {
    if (voice) AsyncStorage.setItem(KEY, JSON.stringify(voice)).catch(() => {});
    else AsyncStorage.removeItem(KEY).catch(() => {});
  } catch {
    /* storage unavailable: the choice just is not remembered */
  }
}

/**
 * The chosen voice identifier for a line, but only when it matches the line's language family: an
 * English voice would mispronounce a Hindi line, so there we return undefined and let the device
 * pick its own default for that language.
 */
export function voiceForLanguage(voice: TutorVoice | null, language: string): string | undefined {
  if (!voice) return undefined;
  return voice.language.slice(0, 2).toLowerCase() === language.slice(0, 2).toLowerCase()
    ? voice.identifier
    : undefined;
}

/** Synchronous resolver for the speak path, from the in-memory cache. */
export function cachedVoiceId(language: string): string | undefined {
  return voiceForLanguage(cache, language);
}
