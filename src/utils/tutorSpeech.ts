import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import * as Speech from 'expo-speech';
import { Platform } from 'react-native';

import { ApiError } from '../api/client';
import { speakTutorText, TUTOR_SPEAK_MAX_CHARS } from '../api/tutor';
import { speechLanguageFor } from './tutor';
import { cachedVoiceId, loadTutorVoiceCache } from './tutorVoice';

// Prime the chosen device voice when the speech module first loads, so the device-voice path can
// apply it without awaiting storage on the first line.
void loadTutorVoiceCache();

/**
 * The tutor's voice (workspace specs/tutor-class-lessons-voice). With `natural` (the access
 * response's naturalVoiceAvailable) a reply is read by the server's natural voice: POST /tutor/speak
 * hands back an MP3, which is written to the cache and played with expo-audio. On any failure
 * (network, 429 TUTOR_VOICE_LIMIT, 503, playback) it falls back to the device voice (expo-speech)
 * with the caller's language and rate. After a 429 the device voice is used for the rest of the app
 * session. Only one line plays at a time: a new one, or stopTutorSpeech(), stops the one before.
 */

export interface TutorSpeechOptions {
  schoolId: string;
  /** Use the server's natural voice (naturalVoiceAvailable). */
  natural: boolean;
  /** Device-voice language tag ('en-IN' / 'hi-IN'); the natural voice picks hi/en from the text. */
  language: string;
  /** Device-voice rate, as the screens used before. */
  rate?: number;
  /** The line finished playing on its own (hands-free listens after this). */
  onDone?: () => void;
  /** Stopped by stopTutorSpeech() or a newer line. */
  onStopped?: () => void;
  /** The device voice failed too. */
  onError?: () => void;
}

/** If the natural voice has not started playing by now, the device voice takes over. */
const NATURAL_START_TIMEOUT_MS = 10_000;

interface Playing {
  id: number;
  options: TutorSpeechOptions;
  player: AudioPlayer | null;
  file: File | null;
  timer: ReturnType<typeof setTimeout> | null;
  settled: boolean;
}

let nextId = 1;
let current: Playing | null = null;
/** Set by a 429 (the student's daily voice allowance is spent): device voice until the app restarts. */
let naturalCapped = false;

function release(entry: Playing) {
  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = null;
  if (entry.player) {
    try {
      entry.player.pause();
    } catch {
      /* already stopped */
    }
    try {
      entry.player.remove();
    } catch {
      /* already released */
    }
    entry.player = null;
  }
  if (entry.file) {
    try {
      entry.file.delete();
    } catch {
      /* the cache gets cleaned anyway */
    }
    entry.file = null;
  }
}

function deviceSpeak(text: string, options: TutorSpeechOptions) {
  Speech.speak(text, {
    language: options.language,
    // The student's chosen voice, when it matches this line's language; else the device default.
    voice: cachedVoiceId(options.language),
    rate: options.rate,
    onDone: options.onDone,
    onStopped: options.onStopped,
    onError: options.onError,
  });
}

/** True when the natural voice would be tried for this text right now. */
export function naturalVoiceUsable(natural: boolean, text: string): boolean {
  return natural && !naturalCapped && text.length > 0 && text.length <= TUTOR_SPEAK_MAX_CHARS;
}

/** Reads one tutor line aloud, stopping whatever is still playing first. */
export function speakTutor(text: string, options: TutorSpeechOptions): void {
  stopTutorSpeech();
  if (!naturalVoiceUsable(options.natural, text)) {
    deviceSpeak(text, options);
    return;
  }
  const entry: Playing = { id: nextId++, options, player: null, file: null, timer: null, settled: false };
  current = entry;
  const isCurrent = () => current?.id === entry.id && !entry.settled;

  const fallBack = () => {
    if (!isCurrent()) return;
    release(entry);
    entry.settled = true;
    current = null;
    deviceSpeak(text, options);
  };

  void (async () => {
    try {
      const language = speechLanguageFor(text).startsWith('hi') ? 'hi' : 'en';
      const res = await speakTutorText(options.schoolId, text, language);
      if (!isCurrent()) return;
      if (!res?.audioBase64) throw new Error('empty audio');
      let uri: string;
      if (Platform.OS === 'web') {
        uri = `data:${res.mimeType || 'audio/mpeg'};base64,${res.audioBase64}`;
      } else {
        const file = new File(Paths.cache, `tutor-voice-${entry.id}-${Date.now()}.mp3`);
        await file.write(res.audioBase64, { encoding: 'base64' });
        entry.file = file;
        if (!isCurrent()) {
          release(entry);
          return;
        }
        uri = file.uri;
      }
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
      if (!isCurrent()) {
        release(entry);
        return;
      }
      const player = createAudioPlayer(uri);
      entry.player = player;
      let started = false;
      player.addListener('playbackStatusUpdate', (status) => {
        if (!isCurrent()) return;
        if (status.playing) started = true;
        if (status.didJustFinish) {
          release(entry);
          entry.settled = true;
          current = null;
          options.onDone?.();
        }
      });
      entry.timer = setTimeout(() => {
        if (!started) fallBack();
      }, NATURAL_START_TIMEOUT_MS);
      player.play();
    } catch (e) {
      if (e instanceof ApiError && (e.status === 429 || e.errorCode === 'TUTOR_VOICE_LIMIT')) naturalCapped = true;
      fallBack();
    }
  })();
}

/** Stops the tutor's voice, natural or device. Safe to call when nothing is playing. */
export function stopTutorSpeech(): void {
  const entry = current;
  current = null;
  if (entry && !entry.settled) {
    entry.settled = true;
    release(entry);
    entry.options.onStopped?.();
  }
  Speech.stop().catch(() => {});
}

/** Tests only: forget the sticky 429 fallback and anything playing. */
export function resetTutorSpeechForTests(): void {
  naturalCapped = false;
  if (current) release(current);
  current = null;
}
