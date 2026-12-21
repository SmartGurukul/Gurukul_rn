import { use as useI18nPlugin } from 'i18next';
import type { ReactElement } from 'react';
import { initReactI18next } from 'react-i18next';
import { Text } from 'react-native';

import type { ClassSection, Employee } from '../api/types';
import { SchoolContext } from '../context/SchoolContext';
import en from '../i18n/locales/en.json';
import { SectionDetailScreen } from '../screens/principal/SectionDetailScreen';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../api/classSections', () => ({ assignClassTeacher: jest.fn() }));
jest.mock('../api/sectionSubjects', () => ({ listTeacherAssignments: jest.fn(() => Promise.resolve([])) }));
const mockShowToast = jest.fn();
jest.mock('../context/ToastContext', () => ({ useToast: () => ({ showToast: mockShowToast }) }));
const mockSession = { role: 'ADMIN', ownerType: 'EMPLOYEE', ownerId: 'admin-1' };
jest.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: mockSession }) }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../components/LanguageSwitch', () => ({ LanguageSwitch: () => null }));
jest.mock('@expo/vector-icons', () => ({ FontAwesome5: () => null }));
// The real picker loads the staff list; here it is a stand-in that records its props.
const mockPickerProps: { current: { onSelect: (e: Employee) => void; filter?: (e: Employee) => boolean } | null } = { current: null };
jest.mock('../components/EmployeePicker', () => ({
  __esModule: true,
  default: (props: { onSelect: (e: Employee) => void; filter?: (e: Employee) => boolean }) => {
    mockPickerProps.current = props;
    return null;
  },
}));

interface ReactTestInstance {
  props: Record<string, unknown>;
  findAllByType(type: unknown): ReactTestInstance[];
  findAllByProps(props: Record<string, unknown>): ReactTestInstance[];
  findByProps(props: Record<string, unknown>): ReactTestInstance;
}
interface ReactTestRenderer {
  root: ReactTestInstance;
}
const { act, create } = jest.requireActual<{
  act(callback: () => Promise<void> | void): Promise<void>;
  create(element: ReactElement): ReactTestRenderer;
}>('react-test-renderer');

const classSectionsApi = jest.requireMock('../api/classSections') as { assignClassTeacher: jest.Mock };

const section: ClassSection = {
  id: 'cs-1',
  schoolId: 'school-1',
  className: '5',
  section: 'A',
  academicYear: '2026-27',
  displayLabel: '5-A',
  classTeacherId: null,
  classTeacherName: null,
};
const teacher = { id: 'emp-1', name: 'Sunita Verma', employeeType: 'TEACHING' } as Employee;

const navigation = { navigate: jest.fn(), goBack: jest.fn(), addListener: jest.fn(() => () => {}) };

function texts(tree: ReactTestRenderer): string[] {
  const flat = (value: unknown): string =>
    Array.isArray(value) ? value.map(flat).join('') : typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  return tree.root.findAllByType(Text).map((node) => flat(node.props.children));
}

async function renderScreen(cs: ClassSection = section): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(
      <SchoolContext.Provider value="school-1">
        <SectionDetailScreen navigation={navigation as never} route={{ key: 'k', name: 'SectionDetail', params: { classSection: cs } } as never} />
      </SchoolContext.Provider>,
    );
  });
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
  mockSession.role = 'ADMIN';
  mockPickerProps.current = null;
});

jest.setTimeout(20000);

describe('SectionDetailScreen class teacher', () => {
  it('opens the teacher picker straight away for a section with no class teacher, teaching staff only', async () => {
    const tree = await renderScreen();
    expect(texts(tree)).toContain(en.sectionDetail.classTeacher.notSet);
    expect(mockPickerProps.current).not.toBeNull();
    expect(mockPickerProps.current!.filter!({ employeeType: 'TEACHING' } as Employee)).toBe(true);
    expect(mockPickerProps.current!.filter!({ employeeType: null } as Employee)).toBe(true);
    expect(mockPickerProps.current!.filter!({ employeeType: 'NON_TEACHING' } as Employee)).toBe(false);
  });

  it('assigns the picked teacher through PATCH /class-sections/{id}/class-teacher and shows them', async () => {
    classSectionsApi.assignClassTeacher.mockResolvedValue({ ...section, classTeacherId: 'emp-1', classTeacherName: 'Sunita Verma' });
    const tree = await renderScreen();
    await act(async () => {
      mockPickerProps.current!.onSelect(teacher);
    });
    expect(classSectionsApi.assignClassTeacher).toHaveBeenCalledWith('school-1', 'cs-1', 'emp-1');
    expect(texts(tree)).toContain('Sunita Verma');
    expect(mockShowToast).toHaveBeenCalledWith('Sunita Verma is now the class teacher', 'success');
    expect(tree.root.findAllByProps({ testID: 'class-teacher-change' }).length).toBeGreaterThan(0);
  });

  it('shows the server refusal (teacher already has a section) and keeps the picker open', async () => {
    classSectionsApi.assignClassTeacher.mockRejectedValue(new Error('This teacher is already the class teacher of another section in this academic year'));
    const tree = await renderScreen();
    await act(async () => {
      mockPickerProps.current!.onSelect(teacher);
    });
    expect(texts(tree)).toContain('This teacher is already the class teacher of another section in this academic year');
    expect(texts(tree)).toContain(en.sectionDetail.classTeacher.notSet);
    expect(mockPickerProps.current).not.toBeNull();
  });

  it('shows the current class teacher with a Change link and no picker until tapped', async () => {
    const tree = await renderScreen({ ...section, classTeacherId: 'emp-2', classTeacherName: 'Ravi Kumar' });
    expect(texts(tree)).toContain('Ravi Kumar');
    expect(mockPickerProps.current).toBeNull();
    await act(async () => {
      (tree.root.findByProps({ testID: 'class-teacher-change' }).props.onPress as () => void)();
    });
    expect(mockPickerProps.current).not.toBeNull();
  });

  it('is not shown to a teacher', async () => {
    mockSession.role = 'TEACHER';
    const tree = await renderScreen();
    expect(texts(tree)).not.toContain(en.sectionDetail.classTeacher.label);
    expect(mockPickerProps.current).toBeNull();
  });
});
