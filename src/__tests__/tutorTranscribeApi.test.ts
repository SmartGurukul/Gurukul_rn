import { api, SLOW_TIMEOUT_MS } from '../api/client';
import { transcribeTutorAudio } from '../api/tutor';

jest.mock('../api/authStorage', () => ({ setStoredSession: jest.fn() }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('../api/client', () => {
  const actual = jest.requireActual('../api/client');
  return { ...actual, api: { ...actual.api, post: jest.fn() } };
});

const post = api.post as jest.Mock;

beforeEach(() => {
  post.mockReset();
  post.mockResolvedValue({ text: 'hello' });
});

describe('transcribeTutorAudio', () => {
  it('sends a fresh multipart body each time, with the slow timeout', async () => {
    await transcribeTutorAudio('school-1', { uri: 'file:///clip.m4a', name: 'answer.m4a', type: 'audio/m4a' });
    const [path, body, schoolId, opts] = post.mock.calls[0];
    expect(path).toBe('/api/v1/tutor/transcribe');
    expect(schoolId).toBe('school-1');
    expect(opts).toEqual({ timeoutMs: SLOW_TIMEOUT_MS });
    expect(typeof body).toBe('function');
    const first = body();
    const second = body();
    expect(first).toBeInstanceOf(FormData);
    expect(second).not.toBe(first);
  });

  it('adds file:// to a bare path so iOS can read the clip', async () => {
    const append = jest.spyOn(FormData.prototype, 'append');
    await transcribeTutorAudio('school-1', { uri: '/var/mobile/clip.m4a', name: 'answer.m4a', type: 'audio/m4a' });
    post.mock.calls[0][1]();
    expect(append).toHaveBeenCalledWith('audio', { uri: 'file:///var/mobile/clip.m4a', name: 'answer.m4a', type: 'audio/m4a' });
    append.mockRestore();
  });
});
