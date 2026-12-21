import { ApiError } from '../api/client';
import { resetTutorSpeechForTests, speakTutor, stopTutorSpeech } from '../utils/tutorSpeech';

jest.mock('../api/authStorage', () => ({ setStoredSession: jest.fn() }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-speech', () => ({ speak: jest.fn(), stop: jest.fn(() => Promise.resolve()) }));
jest.mock('expo-audio', () => ({
  createAudioPlayer: jest.fn(),
  setAudioModeAsync: jest.fn(() => Promise.resolve()),
}));
jest.mock('expo-file-system', () => {
  const written: { name: string; content: string; options: unknown }[] = [];
  const deleted: string[] = [];
  class FakeFile {
    uri: string;
    name: string;
    constructor(_dir: unknown, name: string) {
      this.name = name;
      this.uri = `file:///cache/${name}`;
    }
    write(content: string, options: unknown) {
      written.push({ name: this.name, content, options });
      return Promise.resolve();
    }
    delete() {
      deleted.push(this.name);
    }
  }
  return { File: FakeFile, Paths: { cache: {} }, __written: written, __deleted: deleted };
});
jest.mock('../api/tutor', () => ({ speakTutorText: jest.fn(), TUTOR_SPEAK_MAX_CHARS: 1500 }));

const speech = jest.requireMock('expo-speech') as { speak: jest.Mock; stop: jest.Mock };
const audio = jest.requireMock('expo-audio') as { createAudioPlayer: jest.Mock };
const fs = jest.requireMock('expo-file-system') as { __written: { name: string; content: string; options: unknown }[]; __deleted: string[] };
const tutorApi = jest.requireMock('../api/tutor') as { speakTutorText: jest.Mock };

type StatusListener = (status: { playing: boolean; didJustFinish: boolean }) => void;

function fakePlayer() {
  let listener: StatusListener | null = null;
  const player = {
    play: jest.fn(),
    pause: jest.fn(),
    remove: jest.fn(),
    addListener: jest.fn((_event: string, cb: StatusListener) => {
      listener = cb;
      return { remove: jest.fn() };
    }),
    emit: (status: { playing: boolean; didJustFinish: boolean }) => listener?.(status),
  };
  return player;
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const base = { schoolId: 'school-1', language: 'en-IN', rate: 0.95 };

beforeEach(() => {
  jest.clearAllMocks();
  fs.__written.length = 0;
  fs.__deleted.length = 0;
  resetTutorSpeechForTests();
});

describe('speakTutor', () => {
  it('uses the device voice when the natural voice is not available', () => {
    const onDone = jest.fn();
    speakTutor('Hello there', { ...base, natural: false, onDone });
    expect(tutorApi.speakTutorText).not.toHaveBeenCalled();
    expect(speech.speak).toHaveBeenCalledWith('Hello there', expect.objectContaining({ language: 'en-IN', rate: 0.95, onDone }));
  });

  it('plays the natural voice from a cached MP3 and calls onDone when it finishes', async () => {
    const player = fakePlayer();
    audio.createAudioPlayer.mockReturnValue(player);
    tutorApi.speakTutorText.mockResolvedValue({ audioBase64: 'QUJD', mimeType: 'audio/mpeg' });
    const onDone = jest.fn();

    speakTutor('नमस्ते! आज हम अम्ल पढ़ेंगे।', { ...base, natural: true, onDone });
    await flush();

    expect(tutorApi.speakTutorText).toHaveBeenCalledWith('school-1', 'नमस्ते! आज हम अम्ल पढ़ेंगे।', 'hi');
    expect(fs.__written).toHaveLength(1);
    expect(fs.__written[0]).toEqual(expect.objectContaining({ content: 'QUJD', options: { encoding: 'base64' } }));
    expect(fs.__written[0].name).toMatch(/\.mp3$/);
    expect(audio.createAudioPlayer).toHaveBeenCalledWith(`file:///cache/${fs.__written[0].name}`);
    expect(player.play).toHaveBeenCalled();
    expect(speech.speak).not.toHaveBeenCalled();

    player.emit({ playing: true, didJustFinish: false });
    expect(onDone).not.toHaveBeenCalled();
    player.emit({ playing: false, didJustFinish: true });
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(player.remove).toHaveBeenCalled();
    expect(fs.__deleted).toEqual([fs.__written[0].name]);
  });

  it('falls back to the device voice with the same settings when the natural voice fails', async () => {
    tutorApi.speakTutorText.mockRejectedValue(new ApiError('Voice is not set up', 503, 'TUTOR_TTS_UNAVAILABLE'));
    const onDone = jest.fn();
    speakTutor('Good try!', { ...base, natural: true, onDone });
    await flush();

    expect(speech.speak).toHaveBeenCalledWith('Good try!', expect.objectContaining({ language: 'en-IN', rate: 0.95, onDone }));
    // A 503 is not sticky: the next line tries the natural voice again.
    speakTutor('Next line', { ...base, natural: true });
    await flush();
    expect(tutorApi.speakTutorText).toHaveBeenCalledTimes(2);
  });

  it('stays on the device voice for the rest of the session after the daily cap (429)', async () => {
    tutorApi.speakTutorText.mockRejectedValueOnce(new ApiError('Daily voice limit reached', 429, 'TUTOR_VOICE_LIMIT'));
    speakTutor('First', { ...base, natural: true });
    await flush();
    expect(speech.speak).toHaveBeenCalledTimes(1);

    speakTutor('Second', { ...base, natural: true });
    await flush();
    expect(tutorApi.speakTutorText).toHaveBeenCalledTimes(1);
    expect(speech.speak).toHaveBeenCalledTimes(2);
    expect(speech.speak).toHaveBeenLastCalledWith('Second', expect.objectContaining({ language: 'en-IN' }));
  });

  it('uses the device voice for a line longer than the server takes', () => {
    speakTutor('a'.repeat(1501), { ...base, natural: true });
    expect(tutorApi.speakTutorText).not.toHaveBeenCalled();
    expect(speech.speak).toHaveBeenCalled();
  });

  it('stops natural playback, reports it stopped, and drops a reply that arrives after the stop', async () => {
    const player = fakePlayer();
    audio.createAudioPlayer.mockReturnValue(player);
    tutorApi.speakTutorText.mockResolvedValue({ audioBase64: 'QUJD', mimeType: 'audio/mpeg' });
    const onStopped = jest.fn();
    const onDone = jest.fn();

    speakTutor('Playing', { ...base, natural: true, onStopped, onDone });
    await flush();
    stopTutorSpeech();
    expect(player.remove).toHaveBeenCalled();
    expect(onStopped).toHaveBeenCalledTimes(1);
    expect(speech.stop).toHaveBeenCalled();
    player.emit({ playing: false, didJustFinish: true });
    expect(onDone).not.toHaveBeenCalled();

    // Stopped while the audio was still being fetched: nothing plays when it arrives.
    audio.createAudioPlayer.mockClear();
    speakTutor('Late', { ...base, natural: true });
    stopTutorSpeech();
    await flush();
    expect(audio.createAudioPlayer).not.toHaveBeenCalled();
    expect(speech.speak).not.toHaveBeenCalled();
  });
});
