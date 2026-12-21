import i18n from 'i18next';
import type { ReactElement } from 'react';
import { initReactI18next } from 'react-i18next';
import { Text } from 'react-native';

import type { TutorAccess, TutorCompanionHome, TutorTodayLesson } from '../api/types';
import { SchoolContext } from '../context/SchoolContext';
import en from '../i18n/locales/en.json';
import { TutorHomeScreen } from '../screens/principal/TutorHomeScreen';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../api/tutor', () => ({
  getMyTutorAccess: jest.fn(),
  getMyTutorCompanion: jest.fn(),
  getMyTutorToday: jest.fn(),
  startTutorSession: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../components/LanguageSwitch', () => ({ LanguageSwitch: () => null }));
jest.mock('@expo/vector-icons', () => ({ FontAwesome5: () => null }));
// The character's looping animations outlive the test and only add noise here.
jest.mock('../components/TutorCompanion', () => ({
  ...jest.requireActual('../components/TutorCompanion'),
  TutorCompanion: () => null,
}));

interface ReactTestInstance {
  props: Record<string, unknown>;
  findAllByType(type: unknown): ReactTestInstance[];
  findByProps(props: Record<string, unknown>): ReactTestInstance;
  findAllByProps(props: Record<string, unknown>): ReactTestInstance[];
}
interface ReactTestRenderer {
  root: ReactTestInstance;
}
const { act, create } = jest.requireActual<{
  act(callback: () => Promise<void> | void): Promise<void>;
  create(element: ReactElement): ReactTestRenderer;
}>('react-test-renderer');

const tutorApi = jest.requireMock('../api/tutor') as {
  getMyTutorAccess: jest.Mock;
  getMyTutorCompanion: jest.Mock;
  getMyTutorToday: jest.Mock;
  startTutorSession: jest.Mock;
};

const allowed: TutorAccess = { studentId: 'stu-1', allowed: true, reason: null, entitlement: null, history: [] };

const hatched: TutorCompanionHome = {
  companion: { name: 'Pixel', look: 'TEAL', personality: 'FUNNY', createdAt: '2026-12-01T00:00:00Z' },
  streakDays: 3,
  sessionsThisWeek: 2,
  lastSessionAt: '2026-12-09T10:00:00Z',
  memory: { summary: 'Likes worked examples.', sessionsCovered: 2, updatedAt: '2026-12-09T10:00:00Z' },
  suggestedChapter: { chapterId: 'jesc1-c01', chapterTitle: 'Chemical Reactions and Equations', bookTitle: 'Science', subjectName: 'Science', activeSessionId: null },
  checkIn: 'Pixel reporting for duty! 3 days in a row!',
};

const navigation = { navigate: jest.fn(), goBack: jest.fn(), addListener: jest.fn(() => () => {}) };

function texts(tree: ReactTestRenderer): string[] {
  const flat = (value: unknown): string =>
    Array.isArray(value) ? value.map(flat).join('') : typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  return tree.root.findAllByType(Text).map((node) => flat(node.props.children));
}

async function renderScreen(): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(
      <SchoolContext.Provider value="school-1">
        <TutorHomeScreen navigation={navigation as never} route={{ key: 'k', name: 'TutorHome', params: undefined } as never} />
      </SchoolContext.Provider>,
    );
  });
  return tree;
}

beforeAll(async () => {
  await i18n.use(initReactI18next).init({ lng: 'en', resources: { en: { translation: en } }, interpolation: { escapeValue: false } });
});

beforeEach(() => {
  jest.clearAllMocks();
  tutorApi.getMyTutorAccess.mockResolvedValue(allowed);
  tutorApi.getMyTutorToday.mockResolvedValue({ date: '2026-12-11', lessons: [] });
});

const lesson = (over: Partial<TutorTodayLesson>): TutorTodayLesson => ({
  subjectId: 'sub-sci',
  subjectName: 'Science',
  chapterId: 'jesc1-c02',
  chapterNumber: 2,
  chapterTitle: 'Acids, Bases and Salts',
  bookTitle: 'Science',
  ingested: true,
  mastery: null,
  since: '2026-12-10T04:00:00Z',
  periodNumber: 3,
  today: true,
  activeSessionId: null,
  ...over,
});

describe('TutorHomeScreen', () => {
  it('asks the student to meet their tutor until one is hatched', async () => {
    tutorApi.getMyTutorCompanion.mockResolvedValue({ ...hatched, companion: null, streakDays: 0, checkIn: "I'm your tutor. Give me a name and let's begin!" });
    const tree = await renderScreen();

    expect(texts(tree)).toContain("I'm your tutor. Give me a name and let's begin!");
    expect(texts(tree)).toContain('Meet your tutor');
    expect(tree.root.findAllByProps({ testID: 'tutor-home-streak' })).toHaveLength(0);
    // Talking works before hatching too; the server answers as "your tutor".
    expect(texts(tree)).toContain('Talk to your tutor');
    await act(async () => {
      (tree.root.findByProps({ testID: 'tutor-home-talk' }).props.onPress as () => void)();
    });
    expect(navigation.navigate).toHaveBeenCalledWith('TutorChat');
    await act(async () => {
      (tree.root.findByProps({ testID: 'tutor-home-hatch' }).props.onPress as () => void)();
    });
    expect(navigation.navigate).toHaveBeenCalledWith('TutorCompanionSetup', { first: true });
  });

  it('shows the check-in and streak, talks to the companion, and studies the suggested chapter', async () => {
    tutorApi.getMyTutorCompanion.mockResolvedValue(hatched);
    tutorApi.startTutorSession.mockResolvedValue({ id: 'sess-1', turns: [] });
    const tree = await renderScreen();

    expect(texts(tree)).toContain('Pixel reporting for duty! 3 days in a row!');
    expect(texts(tree)).toContain('3 day streak');
    expect(texts(tree)).toContain('2 sessions this week');
    expect(texts(tree)).toContain('Talk to Pixel');
    expect(texts(tree)).toContain('What Pixel remembers');
    expect(texts(tree)).toContain('Study Chemical Reactions and Equations with Pixel');

    // The primary action opens the open conversation.
    await act(async () => {
      (tree.root.findByProps({ testID: 'tutor-home-talk' }).props.onPress as () => void)();
    });
    expect(navigation.navigate).toHaveBeenCalledWith('TutorChat');
    expect(tutorApi.startTutorSession).not.toHaveBeenCalled();

    // The secondary one starts the suggested chapter's session, as before.
    await act(async () => {
      (tree.root.findByProps({ testID: 'tutor-home-study' }).props.onPress as () => void)();
    });
    expect(tutorApi.startTutorSession).toHaveBeenCalledWith('school-1', 'jesc1-c01', 'VOICE');
    expect(navigation.navigate).toHaveBeenCalledWith('TutorSession', { sessionId: 'sess-1', session: { id: 'sess-1', turns: [] } });

    await act(async () => {
      (tree.root.findByProps({ testID: 'tutor-home-memory' }).props.onPress as () => void)();
    });
    expect(navigation.navigate).toHaveBeenCalledWith('TutorMemory');
  });

  it('resumes the open session instead of starting another', async () => {
    tutorApi.getMyTutorCompanion.mockResolvedValue({
      ...hatched,
      suggestedChapter: { ...hatched.suggestedChapter!, activeSessionId: 'sess-open' },
    });
    const tree = await renderScreen();

    expect(texts(tree)).toContain('Continue with Pixel');
    await act(async () => {
      (tree.root.findByProps({ testID: 'tutor-home-study' }).props.onPress as () => void)();
    });
    expect(tutorApi.startTutorSession).not.toHaveBeenCalled();
    expect(navigation.navigate).toHaveBeenCalledWith('TutorSession', { sessionId: 'sess-open' });
  });

  it('keeps the character but locks talking when access is off', async () => {
    tutorApi.getMyTutorAccess.mockResolvedValue({ ...allowed, allowed: false, reason: 'no_sessions_left' });
    tutorApi.getMyTutorCompanion.mockResolvedValue(hatched);
    const tree = await renderScreen();

    expect(tree.root.findAllByProps({ testID: 'tutor-home-talk' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: 'tutor-home-study' })).toHaveLength(0);
    expect(texts(tree)).toContain('You have used all your sessions. Ask your school for more.');
  });

  it('lists the chapters taught in class, today first, and starts or resumes a session on one', async () => {
    tutorApi.getMyTutorCompanion.mockResolvedValue(hatched);
    tutorApi.getMyTutorToday.mockResolvedValue({
      date: '2026-12-11',
      lessons: [
        lesson({ subjectId: 'sub-math', subjectName: 'Mathematics', chapterId: 'jemh1-c03', chapterNumber: 3, chapterTitle: 'Pair of Linear Equations', today: false, periodNumber: null, activeSessionId: 'sess-math' }),
        lesson({}),
        lesson({ subjectId: 'sub-eng', subjectName: 'English', chapterId: 'jeff1-c01', chapterNumber: 1, chapterTitle: 'A Letter to God', ingested: false }),
      ],
    });
    tutorApi.startTutorSession.mockResolvedValue({ id: 'sess-sci', turns: [] });
    const tree = await renderScreen();

    expect(texts(tree)).toContain('In class');
    const cards = tree.root.findAllByProps({ testID: 'tutor-home-in-class' });
    expect(cards.length).toBeGreaterThan(0);
    const all = texts(tree);
    expect(all).toContain('In class today · Science');
    expect(all).toContain('Ch 2. Acids, Bases and Salts');
    expect(all).toContain('Recently in class · Mathematics');
    expect(all).toContain('Not ready for the tutor yet');
    // Today's subjects come before the rest.
    expect(all.indexOf('In class today · Science')).toBeLessThan(all.indexOf('Recently in class · Mathematics'));

    await act(async () => {
      (tree.root.findByProps({ testID: 'tutor-home-lesson-open-jesc1-c02' }).props.onPress as () => void)();
    });
    expect(tutorApi.startTutorSession).toHaveBeenCalledWith('school-1', 'jesc1-c02', 'VOICE');
    expect(navigation.navigate).toHaveBeenCalledWith('TutorSession', { sessionId: 'sess-sci', session: { id: 'sess-sci', turns: [] } });

    await act(async () => {
      (tree.root.findByProps({ testID: 'tutor-home-lesson-open-jemh1-c03' }).props.onPress as () => void)();
    });
    expect(navigation.navigate).toHaveBeenCalledWith('TutorSession', { sessionId: 'sess-math' });
    expect(tutorApi.startTutorSession).toHaveBeenCalledTimes(1);

    // A chapter the tutor cannot teach yet stays disabled.
    expect(tree.root.findByProps({ testID: 'tutor-home-lesson-open-jeff1-c01' }).props.disabled).toBe(true);
  });

  it('leaves the In class section out when nothing is marked or the call fails', async () => {
    tutorApi.getMyTutorCompanion.mockResolvedValue({ ...hatched, suggestedChapter: { ...hatched.suggestedChapter!, reason: 'IN_CLASS' } });
    tutorApi.getMyTutorToday.mockRejectedValue(new Error('404'));
    const tree = await renderScreen();

    expect(tree.root.findAllByProps({ testID: 'tutor-home-in-class' })).toHaveLength(0);
    // The home itself still works, and the suggestion says it is the class chapter.
    expect(texts(tree)).toContain('Talk to Pixel');
    expect(texts(tree)).toContain('In class now · Science · Chemical Reactions and Equations');
  });
});
