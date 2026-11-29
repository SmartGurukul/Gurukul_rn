import i18n from 'i18next';
import type { ReactElement } from 'react';
import { initReactI18next } from 'react-i18next';
import { Text } from 'react-native';

import type { TutorAccess, TutorChaptersResponse, TutorSessionList } from '../api/types';
import { SchoolContext } from '../context/SchoolContext';
import en from '../i18n/locales/en.json';
import { TutorSubjectsScreen } from '../screens/principal/TutorSubjectsScreen';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../api/auth', () => ({ setPublicBoard: jest.fn() }));
const mockShowToast = jest.fn();
jest.mock('../context/ToastContext', () => ({ useToast: () => ({ showToast: mockShowToast }) }));
jest.mock('../api/tutor', () => ({
  getMyTutorAccess: jest.fn(),
  getTutorChapters: jest.fn(),
  listTutorSessions: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../components/LanguageSwitch', () => ({ LanguageSwitch: () => null }));
jest.mock('@expo/vector-icons', () => ({ FontAwesome5: () => null }));

// react-test-renderer ships no types and the app adds no @types for it: the few calls used here are
// typed in place, the same way tutorChaptersScreen.test.tsx does.
interface ReactTestInstance {
  props: Record<string, unknown>;
  children: (ReactTestInstance | string)[];
  findAllByType(type: unknown): ReactTestInstance[];
  findByProps(props: Record<string, unknown>): ReactTestInstance;
  findAll(predicate: (node: ReactTestInstance) => boolean, options?: { deep: boolean }): ReactTestInstance[];
}
interface ReactTestRenderer {
  root: ReactTestInstance;
}
const { act, create } = jest.requireActual<{
  act(callback: () => Promise<void> | void): Promise<void>;
  create(element: ReactElement): ReactTestRenderer;
}>('react-test-renderer');

const authApi = jest.requireMock('../api/auth') as { setPublicBoard: jest.Mock };
const tutorApi = jest.requireMock('../api/tutor') as {
  getMyTutorAccess: jest.Mock;
  getTutorChapters: jest.Mock;
  listTutorSessions: jest.Mock;
};

const chapters: TutorChaptersResponse = {
  grade: 10,
  chapters: [
    {
      chapterId: 'jesc1-c01',
      bookCode: 'jesc1',
      bookTitle: 'Science',
      subjectKey: 'science',
      subjectName: 'Science',
      chapterNumber: 1,
      title: 'Chemical Reactions and Equations',
      topicCount: 2,
      ingested: true,
      mastery: 0.42,
      lastSessionAt: null,
    },
    {
      chapterId: 'jemh1-c01',
      bookCode: 'jemh1',
      bookTitle: 'Mathematics',
      subjectKey: 'maths',
      subjectName: 'Mathematics',
      chapterNumber: 1,
      title: 'Real Numbers',
      topicCount: 4,
      ingested: true,
      mastery: null,
      lastSessionAt: null,
    },
  ],
};

const access = (over: Partial<TutorAccess>): TutorAccess => ({
  studentId: 'stu-1',
  allowed: true,
  reason: null,
  entitlement: null,
  history: [],
  ...over,
});

const noSessions: TutorSessionList = { sessions: [] };

const navigation = { navigate: jest.fn(), goBack: jest.fn(), addListener: jest.fn(() => () => {}) };

/** Every Text's own string content (a Text's `children` prop; nested elements are skipped). */
function texts(tree: ReactTestRenderer): string[] {
  const flat = (value: unknown): string =>
    Array.isArray(value) ? value.map(flat).join('') : typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  return tree.root.findAllByType(Text).map((node) => flat(node.props.children));
}

function press(node: ReactTestInstance) {
  (node.props.onPress as () => void)();
}

async function renderScreen(schoolId = 'school-1', embedded = false): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(
      <SchoolContext.Provider value={schoolId}>
        <TutorSubjectsScreen
          embedded={embedded}
          navigation={navigation as never}
          route={{ key: 'k', name: 'TutorSubjects', params: undefined } as never}
        />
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
  tutorApi.getTutorChapters.mockResolvedValue(chapters);
  tutorApi.listTutorSessions.mockResolvedValue(noSessions);
});

describe('TutorSubjectsScreen', () => {
  it('lists the subjects as tiles and opens a chapter journey', async () => {
    tutorApi.getMyTutorAccess.mockResolvedValue(access({}));
    const tree = await renderScreen();

    expect(texts(tree)).toContain('Science');
    expect(texts(tree)).toContain('Mathematics');
    press(tree.root.findByProps({ testID: 'tutor-subject-maths' }));
    expect(navigation.navigate).toHaveBeenCalledWith('TutorChapterJourney', { subjectKey: 'maths', subjectName: 'Mathematics' });
  });

  describe('board', () => {
    const OPEN_SCHOOL = '11111111-1111-4111-8111-111111111111';
    const chip = (tree: ReactTestRenderer) => tree.root.findAll((node) => node.props.testID === 'tutor-board-chip', { deep: false });

    it('shows no chip when the server sends no board (older backend)', async () => {
      tutorApi.getMyTutorAccess.mockResolvedValue(access({}));
      const tree = await renderScreen();
      expect(chip(tree)).toHaveLength(0);
    });

    it("a school's student sees the board as a plain chip that does not open a picker", async () => {
      tutorApi.getMyTutorAccess.mockResolvedValue(access({}));
      tutorApi.getTutorChapters.mockResolvedValue({ ...chapters, board: 'ICSE' });
      const tree = await renderScreen();

      const [node] = chip(tree);
      expect(node.props.disabled).toBe(true);
      expect(texts(tree)).toContain(en.tutor.board.ICSE);
      expect(tree.root.findAll((n) => n.props.testID === 'tutor-board-sheet', { deep: false })).toHaveLength(0);
    });

    it('an Open School student picks a board: the server is told and the subjects reload', async () => {
      tutorApi.getMyTutorAccess.mockResolvedValue(access({}));
      tutorApi.getTutorChapters.mockResolvedValueOnce({ ...chapters, board: 'CBSE' }).mockResolvedValue({ ...chapters, board: 'ICSE' });
      authApi.setPublicBoard.mockResolvedValue(undefined);
      const tree = await renderScreen(OPEN_SCHOOL);

      const [node] = chip(tree);
      expect(node.props.disabled).toBe(false);
      await act(async () => {
        press(node);
      });
      expect(texts(tree)).toContain(en.tutor.board.pickTitle);
      await act(async () => {
        press(tree.root.findByProps({ testID: 'tutor-board-option-ICSE' }));
      });

      expect(authApi.setPublicBoard).toHaveBeenCalledWith(OPEN_SCHOOL, 'ICSE');
      expect(tutorApi.getTutorChapters).toHaveBeenCalledTimes(2);
      expect(texts(tree)).toContain(en.tutor.board.ICSE);
      expect(mockShowToast).toHaveBeenCalledWith("You're now learning the ICSE books", 'success');
    });

    it('a failed board change shows the error and keeps the current board', async () => {
      tutorApi.getMyTutorAccess.mockResolvedValue(access({}));
      tutorApi.getTutorChapters.mockResolvedValue({ ...chapters, board: 'CBSE' });
      authApi.setPublicBoard.mockRejectedValue(new Error('Not allowed'));
      const tree = await renderScreen(OPEN_SCHOOL);

      await act(async () => {
        press(chip(tree)[0]);
      });
      await act(async () => {
        press(tree.root.findByProps({ testID: 'tutor-board-option-ICSE' }));
      });

      expect(mockShowToast).toHaveBeenCalledWith('Not allowed', 'error');
      expect(tutorApi.getTutorChapters).toHaveBeenCalledTimes(1);
      expect(texts(tree)).toContain(en.tutor.board.CBSE);
    });

    it('the learner home (embedded, no header) still shows the chip above the hero', async () => {
      tutorApi.getMyTutorAccess.mockResolvedValue(access({}));
      tutorApi.getTutorChapters.mockResolvedValue({ ...chapters, board: 'CBSE' });
      const tree = await renderScreen(OPEN_SCHOOL, true);

      expect(chip(tree)).toHaveLength(1);
      expect(chip(tree)[0].props.disabled).toBe(false);
    });
  });
});
