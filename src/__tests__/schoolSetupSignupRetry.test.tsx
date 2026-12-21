import { use as useI18nPlugin } from 'i18next';
import type { ReactElement } from 'react';
import { initReactI18next } from 'react-i18next';
import { Text, TextInput } from 'react-native';

import { ApiError } from '../api/client';
import en from '../i18n/locales/en.json';
import SchoolSetupScreen from '../screens/SchoolSetupScreen';
import { SIGNUP_TOKEN_MARGIN_MS, signupTokenRejected, usableSignupToken } from '../utils/signupVerification';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../api/schools', () => ({ registerSchool: jest.fn(), requestSignupOtp: jest.fn(), verifySignupOtp: jest.fn() }));
jest.mock('../api/schoolStorage', () => ({ setStoredSchoolId: jest.fn(() => Promise.resolve()) }));
const mockShowToast = jest.fn();
jest.mock('../context/ToastContext', () => ({ useToast: () => ({ showToast: mockShowToast }) }));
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

const schoolsApi = jest.requireMock('../api/schools') as { registerSchool: jest.Mock; requestSignupOtp: jest.Mock; verifySignupOtp: jest.Mock };

const flat = (value: unknown): string =>
  Array.isArray(value) ? value.map(flat).join('') : typeof value === 'string' || typeof value === 'number' ? String(value) : '';

async function type(tree: ReactTestRenderer, values: string[]) {
  const inputs = tree.root.findAllByType(TextInput);
  for (let i = 0; i < values.length; i++) {
    await act(async () => {
      (inputs[i].props.onChangeText as (v: string) => void)(values[i]);
    });
  }
}

async function tap(tree: ReactTestRenderer, label: string) {
  const text = tree.root.findAllByType(Text).find((t) => flat(t.props.children) === label);
  let button: ReactTestInstance | null = text ?? null;
  while (button && typeof button.props.onPress !== 'function') button = button.parent;
  if (!button) throw new Error(`no button "${label}"`);
  await act(async () => {
    (button.props.onPress as () => void)();
  });
}

const onRegistered = jest.fn();

async function reachCodeStep(): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(<SchoolSetupScreen onRegistered={onRegistered} />);
  });
  await type(tree, ['Sunrise School', 'Indore', 'MP', '452001']);
  await tap(tree, en.schoolSetup.next);
  await type(tree, ['A. Sharma', ' 9876543210 ']);
  await tap(tree, en.schoolSetup.sendCode);
  await type(tree, ['123456']);
  return tree;
}

beforeAll(() =>
  useI18nPlugin(initReactI18next).init({
    resources: { en: { translation: en } },
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
  }),
);

beforeEach(() => {
  jest.clearAllMocks();
  schoolsApi.requestSignupOtp.mockResolvedValue(undefined);
  schoolsApi.verifySignupOtp.mockResolvedValue({ signupToken: 'tok-1', expiresAt: new Date(Date.now() + 10 * 60_000).toISOString() });
});

jest.setTimeout(20000);

describe('usableSignupToken', () => {
  const v = { phone: '9876543210', signupToken: 't', expiresAt: '2026-12-21T10:10:00Z' };
  const at = (iso: string) => Date.parse(iso);
  it('returns the token for the same phone while it is still good', () => {
    expect(usableSignupToken(v, '9876543210', at('2026-12-21T10:00:00Z'))).toBe('t');
  });
  it('drops it for another phone, near expiry, or with none kept', () => {
    expect(usableSignupToken(v, '9999999999', at('2026-12-21T10:00:00Z'))).toBeNull();
    expect(usableSignupToken(v, '9876543210', at('2026-12-21T10:10:00Z') - SIGNUP_TOKEN_MARGIN_MS)).toBeNull();
    expect(usableSignupToken(null, '9876543210', 0)).toBeNull();
    expect(usableSignupToken({ ...v, expiresAt: 'garbage' }, '9876543210', 0)).toBeNull();
  });
});

describe('signupTokenRejected', () => {
  it('is true only for the server refusing the token itself', () => {
    expect(signupTokenRejected(new ApiError('Verify your mobile number first', 400))).toBe(true);
    expect(signupTokenRejected(new ApiError('This verification has expired - request a new code', 400))).toBe(true);
    expect(signupTokenRejected(new ApiError('A school named "Sunrise" already exists', 409))).toBe(false);
    expect(signupTokenRejected(new Error('Verify your mobile number first'))).toBe(false);
  });
});

describe('SchoolSetupScreen sign-up retry', () => {
  it('sends the trimmed phone, and after a failed registration retries with the same token without re-verifying', async () => {
    const duplicate = new ApiError('A school named "Sunrise School" is already registered in Indore', 409);
    schoolsApi.registerSchool.mockRejectedValueOnce(duplicate).mockResolvedValueOnce({ school: { id: 'school-1' }, principal: { token: 'x' } });
    const tree = await reachCodeStep();

    await tap(tree, en.schoolSetup.submit);
    expect(schoolsApi.requestSignupOtp).toHaveBeenCalledWith('9876543210');
    expect(schoolsApi.verifySignupOtp).toHaveBeenCalledTimes(1);
    expect(schoolsApi.verifySignupOtp).toHaveBeenCalledWith('9876543210', '123456');
    expect(mockShowToast).toHaveBeenCalledWith('A school named "Sunrise School" is already registered in Indore', 'error');
    expect(onRegistered).not.toHaveBeenCalled();

    await tap(tree, en.schoolSetup.submit);
    expect(schoolsApi.verifySignupOtp).toHaveBeenCalledTimes(1);
    expect(schoolsApi.registerSchool).toHaveBeenCalledTimes(2);
    expect(schoolsApi.registerSchool.mock.calls[1][0]).toMatchObject({ signupToken: 'tok-1', principalPhone: '9876543210' });
    expect(onRegistered).toHaveBeenCalledWith('school-1', { token: 'x' });
  });

  it('verifies again once the server says the token is no longer good', async () => {
    schoolsApi.registerSchool
      .mockRejectedValueOnce(new ApiError('This verification has expired - request a new code', 400))
      .mockResolvedValueOnce({ school: { id: 'school-1' }, principal: { token: 'x' } });
    schoolsApi.verifySignupOtp
      .mockResolvedValueOnce({ signupToken: 'tok-1', expiresAt: new Date(Date.now() + 10 * 60_000).toISOString() })
      .mockResolvedValueOnce({ signupToken: 'tok-2', expiresAt: new Date(Date.now() + 10 * 60_000).toISOString() });
    const tree = await reachCodeStep();

    await tap(tree, en.schoolSetup.submit);
    await tap(tree, en.schoolSetup.submit);
    expect(schoolsApi.verifySignupOtp).toHaveBeenCalledTimes(2);
    expect(schoolsApi.registerSchool.mock.calls[1][0]).toMatchObject({ signupToken: 'tok-2' });
  });

  it('verifies again when the kept token has expired', async () => {
    schoolsApi.verifySignupOtp.mockResolvedValue({ signupToken: 'tok-old', expiresAt: new Date(Date.now() + 1000).toISOString() });
    schoolsApi.registerSchool.mockRejectedValue(new ApiError('Something else', 400));
    const tree = await reachCodeStep();
    await tap(tree, en.schoolSetup.submit);
    await tap(tree, en.schoolSetup.submit);
    expect(schoolsApi.verifySignupOtp).toHaveBeenCalledTimes(2);
  });
});
