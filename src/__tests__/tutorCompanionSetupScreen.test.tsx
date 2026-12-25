import i18n from 'i18next';
import type { ReactElement } from 'react';
import { initReactI18next } from 'react-i18next';
import { Text } from 'react-native';

import { SchoolContext } from '../context/SchoolContext';
import en from '../i18n/locales/en.json';
import { TutorCompanionSetupScreen } from '../screens/principal/TutorCompanionSetupScreen';
import { TutorMemoryScreen } from '../screens/principal/TutorMemoryScreen';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
const mockShowToast = jest.fn();
jest.mock('../context/ToastContext', () => ({ useToast: () => ({ showToast: mockShowToast }) }));
jest.mock('../api/tutor', () => ({
  getMyTutorCompanion: jest.fn(),
  saveMyTutorCompanion: jest.fn(),
  clearMyTutorMemory: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../components/LanguageSwitch', () => ({ LanguageSwitch: () => null }));
jest.mock('@expo/vector-icons', () => ({ FontAwesome5: () => null }));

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
  getMyTutorCompanion: jest.Mock;
  saveMyTutorCompanion: jest.Mock;
  clearMyTutorMemory: jest.Mock;
};

const navigation = { navigate: jest.fn(), goBack: jest.fn(), addListener: jest.fn(() => () => {}) };

function texts(tree: ReactTestRenderer): string[] {
  const flat = (value: unknown): string =>
    Array.isArray(value) ? value.map(flat).join('') : typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  return tree.root.findAllByType(Text).map((node) => flat(node.props.children));
}

const press = (tree: ReactTestRenderer, testID: string) => act(async () => (tree.root.findByProps({ testID }).props.onPress as () => void)());

beforeAll(async () => {
  await i18n.use(initReactI18next).init({ lng: 'en', resources: { en: { translation: en } }, interpolation: { escapeValue: false } });
});

beforeEach(() => jest.clearAllMocks());

describe('TutorCompanionSetupScreen', () => {
  it('hatches a companion from a look, a name idea and a personality', async () => {
    tutorApi.saveMyTutorCompanion.mockResolvedValue({ name: 'Tara', look: 'CORAL', personality: 'CALM' });
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(
        <SchoolContext.Provider value="school-1">
          <TutorCompanionSetupScreen navigation={navigation as never} route={{ key: 'k', name: 'TutorCompanionSetup', params: { first: true } } as never} />
        </SchoolContext.Provider>,
      );
    });
    expect(texts(tree)).toContain('Meet your tutor');
    // Nothing to save until there is a name.
    expect(tree.root.findByProps({ testID: 'tutor-setup-save' }).props.disabled).toBe(true);

    await press(tree, 'tutor-setup-look-CORAL');
    await press(tree, 'tutor-setup-idea-Tara');
    await press(tree, 'tutor-setup-personality-CALM');
    expect(texts(tree)).toContain('Tara');
    await press(tree, 'tutor-setup-save');

    expect(tutorApi.saveMyTutorCompanion).toHaveBeenCalledWith('school-1', { name: 'Tara', look: 'CORAL', personality: 'CALM', character: 'CLASSIC' });
    expect(mockShowToast).toHaveBeenCalledWith('Tara is ready!', 'success');
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('starts from the saved companion when renaming', async () => {
    tutorApi.getMyTutorCompanion.mockResolvedValue({
      companion: { name: 'Pixel', look: 'TEAL', personality: 'FUNNY', createdAt: '2026-12-01T00:00:00Z' },
      streakDays: 0, sessionsThisWeek: 0, lastSessionAt: null, memory: null, suggestedChapter: null, checkIn: '',
    });
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(
        <SchoolContext.Provider value="school-1">
          <TutorCompanionSetupScreen navigation={navigation as never} route={{ key: 'k', name: 'TutorCompanionSetup', params: { first: false } } as never} />
        </SchoolContext.Provider>,
      );
    });
    expect(tree.root.findByProps({ testID: 'tutor-setup-name' }).props.value).toBe('Pixel');
    expect(tree.root.findByProps({ testID: 'tutor-setup-look-TEAL' }).props.accessibilityState).toEqual({ selected: true });
    expect(tree.root.findByProps({ testID: 'tutor-setup-save' }).props.disabled).toBe(false);
  });
});

describe('TutorMemoryScreen', () => {
  it('shows the notes and clears them after confirming', async () => {
    const { Alert } = jest.requireActual<typeof import('react-native')>('react-native');
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
      const confirm = buttons?.find((b) => b.style === 'destructive');
      void confirm?.onPress?.();
    });
    tutorApi.getMyTutorCompanion
      .mockResolvedValueOnce({
        companion: { name: 'Pixel', look: 'TEAL', personality: 'FUNNY', createdAt: '2026-12-01T00:00:00Z' },
        streakDays: 1, sessionsThisWeek: 1, lastSessionAt: '2026-12-09T10:00:00Z',
        memory: { summary: 'Likes worked examples.', sessionsCovered: 2, updatedAt: '2026-12-09T10:00:00Z' },
        suggestedChapter: null, checkIn: '',
      })
      .mockResolvedValueOnce({
        companion: { name: 'Pixel', look: 'TEAL', personality: 'FUNNY', createdAt: '2026-12-01T00:00:00Z' },
        streakDays: 1, sessionsThisWeek: 1, lastSessionAt: '2026-12-09T10:00:00Z', memory: null, suggestedChapter: null, checkIn: '',
      });
    tutorApi.clearMyTutorMemory.mockResolvedValue(undefined);
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(
        <SchoolContext.Provider value="school-1">
          <TutorMemoryScreen navigation={navigation as never} route={{ key: 'k', name: 'TutorMemory', params: undefined } as never} />
        </SchoolContext.Provider>,
      );
    });
    expect(texts(tree)).toContain('Likes worked examples.');
    expect(texts(tree)).toContain('What Pixel remembers');

    await press(tree, 'tutor-memory-clear');
    expect(alert).toHaveBeenCalled();
    expect(tutorApi.clearMyTutorMemory).toHaveBeenCalledWith('school-1');
    expect(mockShowToast).toHaveBeenCalledWith('Cleared', 'success');
    expect(tree.root.findAllByProps({ testID: 'tutor-memory-empty' }).length).toBeGreaterThan(0);
    alert.mockRestore();
  });
});
