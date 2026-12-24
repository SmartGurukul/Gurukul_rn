import { api } from '../api/client';
import { transcribeTutorAudio } from '../api/tutor';

jest.mock('../api/authStorage', () => ({ setStoredSession: jest.fn() }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('../api/client', () => {
  const actual = jest.requireActual('../api/client');
  return { ...actual, api: { ...actual.api, uploadFile: jest.fn() } };
});

const uploadFile = api.uploadFile as jest.Mock;

beforeEach(() => {
  uploadFile.mockReset();
  uploadFile.mockResolvedValue({ text: 'hello' });
});

describe('transcribeTutorAudio', () => {
  it('streams the clip to /transcribe under the "audio" field for the school', async () => {
    await transcribeTutorAudio('school-1', { uri: 'file:///clip.m4a', name: 'answer.m4a', type: 'audio/m4a' });
    const [path, fileUri, options] = uploadFile.mock.calls[0];
    expect(path).toBe('/api/v1/tutor/transcribe');
    expect(fileUri).toBe('file:///clip.m4a');
    expect(options).toEqual({ schoolId: 'school-1', fieldName: 'audio', mimeType: 'audio/m4a' });
  });

  it('adds file:// to a bare path so iOS can read the clip', async () => {
    await transcribeTutorAudio('school-1', { uri: '/var/mobile/clip.m4a', name: 'answer.m4a', type: 'audio/m4a' });
    expect(uploadFile.mock.calls[0][1]).toBe('file:///var/mobile/clip.m4a');
  });

  it('defaults the mime type when none is given', async () => {
    await transcribeTutorAudio('school-1', { uri: 'file:///clip.m4a', name: 'answer.m4a', type: '' });
    expect(uploadFile.mock.calls[0][2].mimeType).toBe('audio/m4a');
  });
});
