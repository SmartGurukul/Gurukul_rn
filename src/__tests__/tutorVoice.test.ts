import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Speech from 'expo-speech';

import {
  cachedVoiceId,
  listTutorVoices,
  loadTutorVoiceCache,
  voiceForLanguage,
  writeTutorVoice,
  type TutorVoice,
} from '../utils/tutorVoice';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(() => Promise.resolve()),
  removeItem: jest.fn(() => Promise.resolve()),
}));
jest.mock('expo-speech', () => ({ getAvailableVoicesAsync: jest.fn() }));

const enVoice: TutorVoice = { identifier: 'en-1', name: 'Aria', language: 'en-IN' };
const hiVoice: TutorVoice = { identifier: 'hi-1', name: 'Kiran', language: 'hi-IN' };

describe('tutorVoice', () => {
  beforeEach(() => jest.clearAllMocks());

  it('lists only English and Hindi voices, de-duped and sorted', async () => {
    (Speech.getAvailableVoicesAsync as jest.Mock).mockResolvedValue([
      { identifier: 'hi-1', name: 'Kiran', language: 'hi-IN' },
      { identifier: 'fr-1', name: 'Zoe', language: 'fr-FR' },
      { identifier: 'en-1', name: 'Aria', language: 'en-IN' },
      { identifier: 'en-1', name: 'Aria', language: 'en-IN' }, // duplicate
    ]);
    const list = await listTutorVoices();
    expect(list.map((v) => v.identifier)).toEqual(['en-1', 'hi-1']); // fr dropped, dup collapsed, en before hi
  });

  it('returns [] when the speech API throws', async () => {
    (Speech.getAvailableVoicesAsync as jest.Mock).mockRejectedValue(new Error('no tts'));
    expect(await listTutorVoices()).toEqual([]);
  });

  it('applies a voice only to a matching language family', () => {
    expect(voiceForLanguage(enVoice, 'en-IN')).toBe('en-1');
    expect(voiceForLanguage(enVoice, 'hi-IN')).toBeUndefined(); // English voice must not read Hindi
    expect(voiceForLanguage(hiVoice, 'hi-IN')).toBe('hi-1');
    expect(voiceForLanguage(null, 'en-IN')).toBeUndefined();
  });

  it('caches the written choice for the synchronous speak path', async () => {
    writeTutorVoice(enVoice);
    expect(cachedVoiceId('en-IN')).toBe('en-1');
    expect(cachedVoiceId('hi-IN')).toBeUndefined();
    writeTutorVoice(null);
    expect(cachedVoiceId('en-IN')).toBeUndefined();
  });

  it('loads a saved choice from storage into the cache', async () => {
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(JSON.stringify(hiVoice));
    await loadTutorVoiceCache();
    expect(cachedVoiceId('hi-IN')).toBe('hi-1');
  });
});
