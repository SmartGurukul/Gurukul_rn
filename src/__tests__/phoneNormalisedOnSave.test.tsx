import { use as useI18nPlugin } from 'i18next';
import type { ReactElement } from 'react';
import { initReactI18next } from 'react-i18next';
import { Text, TextInput } from 'react-native';

import type { Employee, Student } from '../api/types';
import { SchoolContext } from '../context/SchoolContext';
import en from '../i18n/locales/en.json';
import { EmployeeFormScreen } from '../screens/principal/EmployeeFormScreen';
import { StudentFormScreen } from '../screens/principal/StudentFormScreen';
import { cleanPhone, isValidPhone } from '../utils/validators';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../api/students', () => ({ createStudent: jest.fn(), updateStudent: jest.fn() }));
jest.mock('../api/employees', () => ({ createEmployee: jest.fn(), updateEmployee: jest.fn() }));
const mockShowToast = jest.fn();
jest.mock('../context/ToastContext', () => ({ useToast: () => ({ showToast: mockShowToast }) }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../components/LanguageSwitch', () => ({ LanguageSwitch: () => null }));
jest.mock('@expo/vector-icons', () => ({ FontAwesome5: () => null }));
jest.mock('../components/DatePickerField', () => ({ DatePickerField: () => null, parseIsoDate: (v: string) => new Date(v) }));
jest.mock('../components/Dropdown', () => ({ __esModule: true, default: () => null }));
jest.mock('../components/ClassSectionPicker', () => ({ __esModule: true, default: () => null }));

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

const studentsApi = jest.requireMock('../api/students') as { updateStudent: jest.Mock };
const employeesApi = jest.requireMock('../api/employees') as { updateEmployee: jest.Mock };

const flat = (value: unknown): string =>
  Array.isArray(value) ? value.map(flat).join('') : typeof value === 'string' || typeof value === 'number' ? String(value) : '';

async function setInput(tree: ReactTestRenderer, currentValue: string, next: string) {
  const input = tree.root.findAllByType(TextInput).find((i) => i.props.value === currentValue);
  if (!input) throw new Error(`no input with "${currentValue}"`);
  await act(async () => {
    (input.props.onChangeText as (v: string) => void)(next);
  });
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

async function render(element: ReactElement): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(<SchoolContext.Provider value="school-1">{element}</SchoolContext.Provider>);
  });
  return tree;
}

const navigation = { navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), addListener: jest.fn(() => () => {}) };

const student = {
  id: 'stu-1',
  name: 'Rahul',
  dob: '2015-05-15',
  gender: 'MALE',
  address: 'Ujjain',
  parentName: 'Rajesh',
  parentContact: '9876543210',
  classSectionId: 'cs-1',
  admissionDate: '2026-04-01',
  status: 'ACTIVE',
} as unknown as Student;

const employee = {
  id: 'emp-1',
  name: 'Sunita',
  designation: 'Teacher',
  joinDate: '2026-04-01',
  dob: null,
  bankAccount: '',
  contactPhone: '9876543210',
  contactEmail: '',
  status: 'ACTIVE',
  employeeType: 'TEACHING',
} as unknown as Employee;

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
  studentsApi.updateStudent.mockImplementation(async (_s: string, _id: string, req: unknown) => ({ ...student, ...(req as object) }));
  employeesApi.updateEmployee.mockImplementation(async (_s: string, _id: string, req: unknown) => ({ ...employee, ...(req as object) }));
});

jest.setTimeout(20000);

describe('cleanPhone', () => {
  it.each([
    [' 9876543210 ', '9876543210'],
    ['98765 43210', '9876543210'],
    ['+91 98765-43210', '9876543210'],
    ['09876543210', '9876543210'],
    ['919876543210', '9876543210'],
  ])('%p -> %p', (input, expected) => {
    expect(cleanPhone(input)).toBe(expected);
    expect(isValidPhone(cleanPhone(input))).toBe(true);
  });

  it('leaves a number that is not a 10-digit mobile invalid', () => {
    expect(isValidPhone(cleanPhone('12345'))).toBe(false);
    expect(isValidPhone(cleanPhone('98765432101'))).toBe(false);
  });
});

describe('forms send the cleaned mobile', () => {
  it('StudentFormScreen saves " +91 98765 43211 " as 9876543211', async () => {
    const tree = await render(
      <StudentFormScreen navigation={navigation as never} route={{ key: 'k', name: 'StudentForm', params: { student } } as never} />,
    );
    await setInput(tree, '9876543210', ' +91 98765 43211 ');
    await tap(tree, en.common.saveChanges);
    expect(mockShowToast).not.toHaveBeenCalled();
    expect(studentsApi.updateStudent).toHaveBeenCalledWith('school-1', 'stu-1', expect.objectContaining({ parentContact: '9876543211' }));
  });

  it('StudentFormScreen still refuses a number that is not a mobile', async () => {
    const tree = await render(
      <StudentFormScreen navigation={navigation as never} route={{ key: 'k', name: 'StudentForm', params: { student } } as never} />,
    );
    await setInput(tree, '9876543210', '12345');
    await tap(tree, en.common.saveChanges);
    expect(mockShowToast).toHaveBeenCalledWith(en.students.form.errors.parentContact, 'error');
    expect(studentsApi.updateStudent).not.toHaveBeenCalled();
  });

  it('EmployeeFormScreen saves "98765 43211 " as 9876543211, and a blank number as blank', async () => {
    const tree = await render(
      <EmployeeFormScreen navigation={navigation as never} route={{ key: 'k', name: 'EmployeeForm', params: { employee } } as never} />,
    );
    await setInput(tree, '9876543210', '98765 43211 ');
    await tap(tree, en.common.saveChanges);
    expect(employeesApi.updateEmployee).toHaveBeenCalledWith('school-1', 'emp-1', expect.objectContaining({ contactPhone: '9876543211' }));

    await setInput(tree, '98765 43211 ', '   ');
    await tap(tree, en.common.saveChanges);
    expect(employeesApi.updateEmployee).toHaveBeenLastCalledWith('school-1', 'emp-1', expect.objectContaining({ contactPhone: '' }));
  });
});
