import {
  AudioQuality,
  IOSOutputFormat,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
  type RecordingOptions,
} from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ApiError, NetworkError } from '../api/client';
import { getErrorMessage } from '../api/errorMessage';
import { getMyTutorAccess, transcribeTutorAudio } from '../api/tutor';
import { stopTutorSpeech } from '../utils/tutorSpeech';

/** Longest clip the server accepts (contract: ≤ 60 s, ≤ 10 MB). */
export const MAX_RECORDING_SECONDS = 60;

/**
 * Speech only, mono, 16 kHz, 32 kbps AAC: about 4 KB a second, so a full minute stays near 250 KB.
 * The server's front proxy caps uploads at 1 MB and the stereo 128 kbps preset went past it, which
 * the phone reported as a network failure.
 */
const SPEECH_RECORDING: RecordingOptions = {
  extension: '.m4a',
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 32000,
  // Levels for hands-free turns: listening stops on its own after a pause (specs/ai-tutor-companion).
  isMeteringEnabled: true,
  android: { extension: '.m4a', outputFormat: 'mpeg4', audioEncoder: 'aac' },
  ios: { extension: '.m4a', outputFormat: IOSOutputFormat.MPEG4AAC, audioQuality: AudioQuality.MEDIUM },
  web: { mimeType: 'audio/webm', bitsPerSecond: 32000 },
};

/**
 * Hands-free turns: a clip ends after this long below the speech level once speech was heard, or
 * after HANDS_FREE_NOTHING_MS without any. Levels are dBFS from the recorder's metering; -35 dB
 * separates a voice near the phone from room noise on the phones tried, and the stop button stays.
 */
const SPEECH_LEVEL_DB = -35;
const HANDS_FREE_PAUSE_MS = 1500;
const HANDS_FREE_NOTHING_MS = 7000;

interface Options {
  schoolId: string;
  /** Stop the clip on its own after a pause in speech (hands-free). */
  autoStop: boolean;
  /** True while something else is in flight (a reply), so a new clip does not start. */
  busy: boolean;
  /** What the student said, already trimmed and non-empty. */
  onTranscript: (text: string) => void | Promise<void>;
}

/**
 * Voice input for the tutor screens (session and companion chat): records a short speech clip with
 * expo-audio, sends it to the server's speech-to-text, and hands the text back. The mic stays hidden
 * until the server says it has a speech provider, and hides for good after TUTOR_STT_UNAVAILABLE.
 * With `autoStop`, the clip ends by itself after the student stops talking (recorder metering).
 */
export function useTutorVoiceInput({ schoolId, autoStop, busy, onTranscript }: Options) {
  const { t } = useTranslation();
  const recorder = useAudioRecorder(SPEECH_RECORDING);
  const recorderState = useAudioRecorderState(recorder, 200);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [transcribing, setTranscribing] = useState(false);
  // Hidden until the server says it has a speech provider, so nothing is recorded that cannot be heard.
  const [micHidden, setMicHidden] = useState(true);
  const [micNotice, setMicNotice] = useState<string | null>(null);
  // The access response also says whether the server can read replies in a natural voice.
  const [naturalVoice, setNaturalVoice] = useState(false);

  const heardSpeechAt = useRef<number | null>(null);
  const listenStartedAt = useRef<number>(0);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);
  // Read through a ref so the timers that stop a clip always hand the text to the latest callback.
  const onTranscriptRef = useRef(onTranscript);
  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);
  const recordingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    getMyTutorAccess(schoolId)
      .then((access) => {
        if (cancelled) return;
        setMicHidden(!access.voiceInputAvailable);
        setNaturalVoice(!!access.naturalVoiceAvailable);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [schoolId]);

  const clearRecordingTimers = () => {
    if (stopTimer.current) clearTimeout(stopTimer.current);
    if (tick.current) clearInterval(tick.current);
    stopTimer.current = null;
    tick.current = null;
  };

  useEffect(() => () => clearRecordingTimers(), []);

  /** Stops the clip and throws it away (leaving the screen, or the student tapped elsewhere). */
  const cancelRecording = useCallback(async () => {
    clearRecordingTimers();
    if (!recordingRef.current) return;
    recordingRef.current = false;
    setRecording(false);
    try {
      await recorder.stop();
    } catch {
      /* already stopped */
    } finally {
      setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    }
  }, [recorder]);

  /** Stops the clip, transcribes it and hands the text on. */
  const stopRecording = useCallback(async () => {
    clearRecordingTimers();
    recordingRef.current = false;
    setRecording(false);
    try {
      await recorder.stop();
    } catch {
      return;
    } finally {
      setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    }
    const uri = recorder.uri;
    if (!uri) return;
    setTranscribing(true);
    setMicNotice(null);
    let spoken: string;
    try {
      const clip = { uri, name: 'answer.m4a', type: 'audio/m4a' };
      let result;
      try {
        result = await transcribeTutorAudio(schoolId, clip);
      } catch (first) {
        // One quiet retry when the upload itself failed (a dropped connection on mobile data).
        if (!(first instanceof NetworkError && first.reason === 'offline')) throw first;
        result = await transcribeTutorAudio(schoolId, clip);
      }
      spoken = result.text.trim();
    } catch (e) {
      setTranscribing(false);
      if (e instanceof ApiError && e.errorCode === 'TUTOR_STT_UNAVAILABLE') {
        setMicHidden(true);
        setMicNotice(e.message || t('tutor.session.voiceUnavailable'));
      } else if (e instanceof NetworkError) {
        // Say it was the recording that did not get through, and why, instead of a bare "offline".
        setMicNotice(t('tutor.session.voiceUploadFailed', { reason: e.detail || e.message }));
      } else {
        setMicNotice(getErrorMessage(e));
      }
      return;
    }
    setTranscribing(false);
    if (!spoken) {
      setMicNotice(t('tutor.session.nothingHeard'));
      return;
    }
    try {
      await onTranscriptRef.current(spoken);
    } catch (e) {
      setMicNotice(getErrorMessage(e));
    }
  }, [recorder, schoolId, t]);

  const startRecording = useCallback(async () => {
    if (recordingRef.current || transcribing || busy) return;
    setMicNotice(null);
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setMicNotice(t('tutor.session.micDenied'));
        return;
      }
      stopTutorSpeech();
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      heardSpeechAt.current = null;
      listenStartedAt.current = Date.now();
      recordingRef.current = true;
      setRecording(true);
      setSeconds(0);
      tick.current = setInterval(() => setSeconds((s) => s + 1), 1000);
      stopTimer.current = setTimeout(() => void stopRecording(), MAX_RECORDING_SECONDS * 1000);
    } catch (e) {
      recordingRef.current = false;
      setRecording(false);
      clearRecordingTimers();
      setMicNotice(getErrorMessage(e));
    }
  }, [busy, recorder, stopRecording, t, transcribing]);

  // Hands-free stop: speech heard, then a pause; or nothing heard at all for a while.
  useEffect(() => {
    if (!recording || !autoStop) return;
    const level = recorderState.metering;
    const now = Date.now();
    if (typeof level === 'number' && level > SPEECH_LEVEL_DB) {
      heardSpeechAt.current = now;
      return;
    }
    if (heardSpeechAt.current !== null) {
      if (now - heardSpeechAt.current >= HANDS_FREE_PAUSE_MS) void stopRecording();
    } else if (now - listenStartedAt.current >= HANDS_FREE_NOTHING_MS) {
      void stopRecording();
    }
  }, [recorderState, recording, autoStop, stopRecording]);

  return {
    recording,
    seconds,
    transcribing,
    micHidden,
    micNotice,
    setMicNotice,
    naturalVoice,
    startRecording,
    stopRecording,
    cancelRecording,
  };
}
