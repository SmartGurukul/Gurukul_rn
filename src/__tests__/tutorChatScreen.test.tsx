import AsyncStorage from '@react-native-async-storage/async-storage';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { Text } from 'react-native';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';

import { ApiError } from '../api/client';
import type { TutorChatMessage, TutorChatReply, TutorChatThread } from '../api/types';
import { SchoolContext } from '../context/SchoolContext';
import en from '../i18n/locales/en.json';
import { TutorChatScreen } from '../screens/principal/TutorChatScreen';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../components/LanguageSwitch', () => ({ LanguageSwitch: () => null }));
jest.mock('@expo/vector-icons', () => ({ FontAwesome5: () => null }));
// The character's looping animations only add noise here.
jest.mock('../components/TutorCompanion', () => ({
  ...jest.requireActual('../components/TutorCompanion'),
  TutorCompanion: () => null,
}));
jest.mock('../hooks/useKeyboardInset', () => ({ useKeyboardInset: () => 0 }));
jest.mock('../hooks/useComposerBottomPadding', () => ({ useComposerBottomPadding: () => 0 }));
jest.mock('expo-speech', () => ({ speak: jest.fn(), stop: jest.fn(() => Promise.resolve()) }));
jest.mock('expo-audio', () => ({
  AudioQuality: { MEDIUM: 'medium' },
  IOSOutputFormat: { MPEG4AAC: 'aac' },
  requestRecordingPermissionsAsync: jest.fn(() => Promise.resolve({ granted: false })),
  setAudioModeAsync: jest.fn(() => Promise.resolve()),
  useAudioRecorder: () => ({ uri: null, stop: jest.fn(), record: jest.fn(), prepareToRecordAsync: jest.fn() }),
  useAudioRecorderState: () => ({ isRecording: false, durationMillis: 0, canRecord: true, metering: undefined }),
}));
jest.mock('../api/tutor', () => ({
  getMyTutorAccess: jest.fn(),
  getTutorChat: jest.fn(),
  sendTutorChat: jest.fn(),
  startTutorSession: jest.fn(),
  transcribeTutorAudio: jest.fn(),
}));

const tutorApi = jest.requireMock('../api/tutor') as {
  getMyTutorAccess: jest.Mock;
  getTutorChat: jest.Mock;
  sendTutorChat: jest.Mock;
  startTutorSession: jest.Mock;
};
const speech = jest.requireMock('expo-speech') as { speak: jest.Mock; stop: jest.Mock };
const audio = jest.requireMock('expo-audio') as { requestRecordingPermissionsAsync: jest.Mock };

// The global instance, as the app's error messages (getErrorMessage) translate through it.
beforeAll(async () => {
  await i18n.use(initReactI18next).init({ lng: 'en', resources: { en: { translation: en } }, interpolation: { escapeValue: false } });
});

const message = (over: Partial<TutorChatMessage>): TutorChatMessage => ({
  id: 'm1',
  role: 'COMPANION',
  content: 'Hello',
  createdAt: '2026-12-10T04:00:00Z',
  citations: [],
  ...over,
});

const suggestedChapter = { chapterId: 'jesc1-c01', chapterTitle: 'Chemical Reactions and Equations', bookTitle: 'Science', subjectName: 'Science', activeSessionId: null };

const thread: TutorChatThread = {
  companion: { name: 'Pixel', look: 'TEAL', personality: 'FUNNY', createdAt: '2026-12-01T00:00:00Z' },
  messages: [
    message({ id: 'm1', role: 'STUDENT', content: 'What is rusting?', createdAt: '2026-12-09T10:00:00Z' }),
    message({
      id: 'm2',
      content: 'Rusting is iron reacting with oxygen and water.',
      createdAt: '2026-12-09T10:00:05Z',
      citations: [{ bookTitle: 'Science', chapterTitle: 'Chemical Reactions and Equations' }],
    }),
    message({ id: 'greet', content: 'Good morning Asha! Ready for a chat?', createdAt: '2026-12-10T04:00:00Z' }),
  ],
  hasMore: true,
  suggestedChapter: null,
};

const navigation = { goBack: jest.fn(), navigate: jest.fn(), addListener: jest.fn(() => () => {}) };

async function render(): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(
      <SchoolContext.Provider value="school-1">
        <TutorChatScreen route={{ key: 'r', name: 'TutorChat', params: undefined }} navigation={navigation as never} />
      </SchoolContext.Provider>,
    );
  });
  await act(async () => {});
  return tree;
}

function textOf(node: ReactTestInstance): string {
  return node.children.map((c) => (typeof c === 'string' ? c : textOf(c))).join('');
}
function texts(tree: ReactTestRenderer): string {
  return tree.root.findAllByType(Text).map(textOf).join('\n');
}
function byTestId(tree: ReactTestRenderer, testID: string): ReactTestInstance {
  return tree.root.findByProps({ testID });
}
function has(tree: ReactTestRenderer, testID: string): boolean {
  return tree.root.findAll((n) => n.props.testID === testID).length > 0;
}
function press(node: ReactTestInstance) {
  (node.props.onPress as () => void)();
}

jest.setTimeout(20000);

describe('TutorChatScreen', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    tutorApi.getMyTutorAccess.mockResolvedValue({ allowed: true, voiceInputAvailable: true });
    tutorApi.getTutorChat.mockResolvedValue(thread);
  });

  it('renders the thread with the companion, citations, and loads earlier messages', async () => {
    const tree = await render();
    const out = texts(tree);
    expect(out).toContain('Pixel');
    expect(out).toContain('What is rusting?');
    expect(out).toContain('Rusting is iron reacting with oxygen and water.');
    expect(out).toContain('From: Science · Chemical Reactions and Equations');
    expect(out).toContain('Good morning Asha! Ready for a chat?');
    expect(tutorApi.getTutorChat).toHaveBeenCalledWith('school-1');
    // Hands-free is off until the student turns it on, so the greeting is not read aloud.
    expect(speech.speak).not.toHaveBeenCalled();

    tutorApi.getTutorChat.mockResolvedValueOnce({
      ...thread,
      messages: [message({ id: 'm0', role: 'STUDENT', content: 'Hi Pixel', createdAt: '2026-12-08T10:00:00Z' })],
      hasMore: false,
    });
    await act(async () => press(byTestId(tree, 'tutor-chat-earlier')));
    expect(tutorApi.getTutorChat).toHaveBeenLastCalledWith('school-1', { before: '2026-12-09T10:00:00Z' });
    expect(texts(tree)).toContain('Hi Pixel');
    expect(has(tree, 'tutor-chat-earlier')).toBe(false);
  });

  it('shows the student line and a typing indicator at once, then the reply', async () => {
    let resolve!: (r: TutorChatReply) => void;
    tutorApi.sendTutorChat.mockReturnValue(new Promise<TutorChatReply>((r) => (resolve = r)));
    const tree = await render();

    act(() => (byTestId(tree, 'tutor-chat-input').props.onChangeText as (v: string) => void)('I have a test tomorrow'));
    await act(async () => press(byTestId(tree, 'tutor-chat-send')));
    expect(tutorApi.sendTutorChat).toHaveBeenCalledWith('school-1', 'I have a test tomorrow');
    expect(texts(tree)).toContain('I have a test tomorrow');
    expect(has(tree, 'tutor-chat-typing')).toBe(true);
    expect(texts(tree)).toContain('Pixel is typing…');

    await act(async () =>
      resolve({
        studentMessage: message({ id: 's9', role: 'STUDENT', content: 'I have a test tomorrow', createdAt: '2026-12-10T05:00:00Z' }),
        reply: message({ id: 'r9', content: 'You have got this! Which subject?', createdAt: '2026-12-10T05:00:02Z' }),
        suggestedChapter: null,
      }),
    );
    const out = texts(tree);
    expect(out).toContain('You have got this! Which subject?');
    expect(out.split('I have a test tomorrow').length - 1).toBe(1);
    expect(has(tree, 'tutor-chat-typing')).toBe(false);
    // Typed with hands-free off: the reply is not read aloud.
    expect(speech.speak).not.toHaveBeenCalled();
  });

  it('offers the suggested chapter and opens a session on it', async () => {
    tutorApi.getTutorChat.mockResolvedValue({ ...thread, suggestedChapter });
    tutorApi.startTutorSession.mockResolvedValue({ id: 'sess-1', turns: [] });
    const tree = await render();

    expect(texts(tree)).toContain('Study Chemical Reactions and Equations with Pixel');
    await act(async () => press(byTestId(tree, 'tutor-chat-study')));
    expect(tutorApi.startTutorSession).toHaveBeenCalledWith('school-1', 'jesc1-c01', 'VOICE');
    expect(navigation.navigate).toHaveBeenCalledWith('TutorSession', { sessionId: 'sess-1', session: { id: 'sess-1', turns: [] } });
  });

  it('shows the friendly daily-limit message on a 429 and keeps the text', async () => {
    tutorApi.sendTutorChat.mockRejectedValue(new ApiError('Daily limit reached', 429, 'AI_USER_DAILY_LIMIT'));
    const tree = await render();

    act(() => (byTestId(tree, 'tutor-chat-input').props.onChangeText as (v: string) => void)('One more question'));
    await act(async () => press(byTestId(tree, 'tutor-chat-send')));
    expect(texts(tree)).toContain(en.errors.codes.AI_USER_DAILY_LIMIT);
    expect(byTestId(tree, 'tutor-chat-input').props.value).toBe('One more question');
    expect(has(tree, 'tutor-chat-typing')).toBe(false);
  });

  it('in hands-free mode reads the greeting aloud once, in Hindi when it is in Devanagari, then listens', async () => {
    await AsyncStorage.setItem('tutor.chat.handsFree:school-1', '1');
    tutorApi.getTutorChat.mockResolvedValue({
      ...thread,
      messages: [...thread.messages, message({ id: 'greet-hi', content: 'नमस्ते आशा! आज क्या पढ़ें?', createdAt: '2026-12-10T04:30:00Z' })],
    });
    const tree = await render();

    expect(byTestId(tree, 'tutor-chat-hands-free').props.accessibilityState).toEqual({ checked: true });
    expect(speech.speak).toHaveBeenCalledTimes(1);
    const [spoken, options] = speech.speak.mock.calls[0] as [string, { language: string; onDone: () => void }];
    expect(spoken).toBe('नमस्ते आशा! आज क्या पढ़ें?');
    expect(options.language).toBe('hi-IN');

    // When the companion finishes speaking, listening starts again on its own.
    await act(async () => options.onDone());
    expect(audio.requestRecordingPermissionsAsync).toHaveBeenCalled();

    // Opening the chat again does not re-read the same greeting.
    speech.speak.mockClear();
    await act(async () => tree.unmount());
    await render();
    expect(speech.speak).not.toHaveBeenCalled();
  });

  it('switching hands-free off is remembered', async () => {
    await AsyncStorage.setItem('tutor.chat.handsFree:school-1', '1');
    const tree = await render();
    await act(async () => press(byTestId(tree, 'tutor-chat-hands-free')));
    expect(byTestId(tree, 'tutor-chat-hands-free').props.accessibilityState).toEqual({ checked: false });
    expect(await AsyncStorage.getItem('tutor.chat.handsFree:school-1')).toBe('0');
  });
});
