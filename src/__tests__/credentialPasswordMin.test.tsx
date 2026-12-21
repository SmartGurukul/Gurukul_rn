import { use as useI18nPlugin } from 'i18next';
import type { ReactElement } from 'react';
import { initReactI18next } from 'react-i18next';
import { Text, TextInput } from 'react-native';

import type { Employee } from '../api/types';
import { SchoolContext } from '../context/SchoolContext';
import en from '../i18n/locales/en.json';
import { EmployeeDetailScreen } from '../screens/principal/EmployeeDetailScreen';
import { MIN_PASSWORD_LENGTH, isLongEnoughPassword } from '../utils/validators';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../api/credentials', () => ({ createEmployeeCredential: jest.fn(), setEmployeeRole: jest.fn() }));
jest.mock('../api/calls', () => ({ startImmediateCall: jest.fn() }));
jest.mock('../api/chat', () => ({ createConversation: jest.fn() }));
jest.mock('../hooks/useGoogleMeetGate', () => ({ useGoogleMeetGate: () => jest.fn() }));
jest.mock('../components/AttendanceIdentifiersPanel', () => ({ AttendanceIdentifiersPanel: () => null }));
jest.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { role: 'ADMIN', ownerType: 'EMPLOYEE', ownerId: 'admin-1' } }) }));
jest.mock('../context/ToastContext', () => ({ useToast: () => ({ showToast: jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../components/LanguageSwitch', () => ({ LanguageSwitch: () => null }));
jest.mock('@expo/vector-icons', () => ({ FontAwesome5: () => null }));

interface ReactTestInstance {
  props: Record<string, unknown>;
  parent: ReactTestInstance | null;
  findAllByType(type: unknown): ReactTestInstance[];
}
interface ReactTestRenderer {
  root: ReactTestInstance;
}
const { act, create } = jest.requireActual<{
  act(callback: () => Promise<void> | void): Promise<void>;
  create(element: ReactElement): ReactTestRenderer;
}>('react-test-renderer');

const credentialsApi = jest.requireMock('../api/credentials') as { createEmployeeCredential: jest.Mock };

const flat = (value: unknown): string =>
  Array.isArray(value) ? value.map(flat).join('') : typeof value === 'string' || typeof value === 'number' ? String(value) : '';
const texts = (tree: ReactTestRenderer) => tree.root.findAllByType(Text).map((n) => flat(n.props.children));

function button(tree: ReactTestRenderer, label: string): ReactTestInstance {
  const text = tree.root.findAllByType(Text).find((t) => flat(t.props.children) === label);
  let node: ReactTestInstance | null = text ?? null;
  while (node && typeof node.props.onPress !== 'function') node = node.parent;
  if (!node) throw new Error(`no button "${label}"`);
  return node;
}

async function typeInto(tree: ReactTestRenderer, index: number, value: string) {
  await act(async () => {
    (tree.root.findAllByType(TextInput)[index].props.onChangeText as (v: string) => void)(value);
  });
}

const employee = {
  id: 'emp-1',
  name: 'Sunita',
  designation: 'Teacher',
  joinDate: '2026-04-01',
  status: 'ACTIVE',
  role: null,
  employeeType: 'TEACHING',
  contactPhone: '9876543210',
} as unknown as Employee;

beforeAll(() =>
  useI18nPlugin(initReactI18next).init({
    resources: { en: { translation: en } },
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
  }),
);

jest.setTimeout(20000);

describe('isLongEnoughPassword', () => {
  it('needs at least 8 characters', () => {
    expect(MIN_PASSWORD_LENGTH).toBe(8);
    expect(isLongEnoughPassword('1234567')).toBe(false);
    expect(isLongEnoughPassword('12345678')).toBe(true);
  });
});

describe('EmployeeDetailScreen login credentials', () => {
  it('keeps Create off and says why while the password is under 8 characters', async () => {
    credentialsApi.createEmployeeCredential.mockResolvedValue({});
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(
        <SchoolContext.Provider value="school-1">
          <EmployeeDetailScreen
            navigation={{ navigate: jest.fn(), goBack: jest.fn(), addListener: jest.fn(() => () => {}) } as never}
            route={{ key: 'k', name: 'EmployeeDetail', params: { employee } } as never}
          />
        </SchoolContext.Provider>,
      );
    });
    await act(async () => {
      (button(tree, 'Set login credentials').props.onPress as () => void)();
    });
    await typeInto(tree, 0, 'sunita');
    await typeInto(tree, 1, 'abc1234');
    const tooShort = en.credentials.passwordTooShort.replace('{{min}}', '8');
    expect(texts(tree)).toContain(tooShort);
    expect(button(tree, 'Create credential').props.disabled).toBe(true);

    await typeInto(tree, 1, 'abc12345');
    expect(texts(tree)).not.toContain(tooShort);
    expect(button(tree, 'Create credential').props.disabled).toBe(false);
    await act(async () => {
      (button(tree, 'Create credential').props.onPress as () => void)();
    });
    expect(credentialsApi.createEmployeeCredential).toHaveBeenCalledWith('school-1', 'emp-1', { username: 'sunita', password: 'abc12345', role: 'TEACHER' });
  });
});
