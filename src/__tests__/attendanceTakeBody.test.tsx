import i18n from 'i18next';
import type { ReactElement } from 'react';
import { initReactI18next } from 'react-i18next';

import type { ClassSection, Student } from '../api/types';
import { AttendanceTakeBody } from '../screens/principal/AttendanceTakeBody';
import en from '../i18n/locales/en.json';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../api/errorMessage', () => ({ getErrorMessage: () => 'error' }));
jest.mock('../api/employees', () => ({
  getEmployee: jest.fn(() => Promise.resolve({ name: 'Asha' })),
  isActiveEmployee: () => true,
  searchEmployees: jest.fn(),
}));
jest.mock('../api/classSections', () => ({ listStudentsInClassSection: jest.fn() }));
jest.mock('../api/attendance', () => ({ getSectionAttendance: jest.fn(), markSectionAttendance: jest.fn() }));
jest.mock('../context/AuthContext', () => ({
  useAuth: () => ({ session: { role: 'TEACHER', ownerId: 'emp-1' } }),
}));
jest.mock('../context/SchoolContext', () => ({ useSchoolId: () => 'school-1' }));
jest.mock('../hooks/useBottomInset', () => ({ useBottomInset: () => 0 }));
jest.mock('../hooks/useKeyboardInset', () => ({ useKeyboardInset: () => 0 }));
jest.mock('../components/DatePickerField', () => {
  const { Pressable } = jest.requireActual('react-native');
  return {
    DatePickerField: ({ value, onChange }: { value: string; onChange: (iso: string) => void }) => (
      <Pressable testID="date-picker" accessibilityLabel={value} onPress={() => onChange('2026-12-09')} />
    ),
  };
});
jest.mock('../components/SearchBar', () => ({ SearchBar: () => null }));
jest.mock('../components/ErrorNotice', () => ({ ErrorNotice: () => null }));

interface ReactTestInstance {
  props: Record<string, unknown>;
  parent: ReactTestInstance | null;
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

const sectionsApi = jest.requireMock('../api/classSections') as { listStudentsInClassSection: jest.Mock };
const attendanceApi = jest.requireMock('../api/attendance') as { getSectionAttendance: jest.Mock; markSectionAttendance: jest.Mock };

const section = { id: 'sec-1', classTeacherId: 'emp-1', classTeacherName: 'Asha' } as ClassSection;
const roster = [
  { id: 's1', name: 'Aarav', rollNumber: '1' },
  { id: 's2', name: 'Diya', rollNumber: '2' },
] as Student[];

const flush = () => act(async () => Promise.resolve());

/** The "Submit attendance" Pressable (the nearest button above its label). */
function submitButton(root: ReactTestInstance): ReactTestInstance {
  let node: ReactTestInstance | null = root.findAllByProps({ children: 'Submit attendance' })[0];
  while (node && typeof node.props.onPress !== 'function') node = node.parent;
  if (!node) throw new Error('no submit button');
  return node;
}

function selected(root: ReactTestInstance, label: string) {
  return (root.findByProps({ accessibilityLabel: label }).props.accessibilityState as { selected: boolean }).selected;
}

// The screen's words come from en.json (the register's labels, "Submit attendance").
beforeAll(async () => {
  await i18n.use(initReactI18next).init({ lng: 'en', resources: { en: { translation: en } }, interpolation: { escapeValue: false } });
});

describe('AttendanceTakeBody', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    sectionsApi.listStudentsInClassSection.mockResolvedValue(roster);
  });

  it('loads the saved register for the selected date and drops it when the date changes', async () => {
    attendanceApi.getSectionAttendance.mockImplementation((_school: string, _section: string, date: string) =>
      Promise.resolve({
        entries: date === '2026-12-09' ? [] : [{ studentId: 's1', status: 'ABSENT', method: null }, { studentId: 's2', status: 'PRESENT', method: 'RFID' }],
      }),
    );
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(<AttendanceTakeBody classSection={section} />);
    });
    await flush();

    // The day's saved marks show without a separate "load" tap.
    expect(attendanceApi.getSectionAttendance).toHaveBeenCalledTimes(1);
    expect(selected(renderer.root, 'Aarav: Absent')).toBe(true);
    expect(selected(renderer.root, 'Diya: Present')).toBe(true);
    expect(submitButton(renderer.root).props.disabled).toBe(false);

    // Changing the date clears every mark and loads that date's register (empty here).
    await act(async () => {
      (renderer.root.findByProps({ testID: 'date-picker' }).props.onPress as () => void)();
    });
    await flush();
    expect(attendanceApi.getSectionAttendance).toHaveBeenLastCalledWith('school-1', 'sec-1', '2026-12-09');
    expect(selected(renderer.root, 'Aarav: Absent')).toBe(false);
    expect(selected(renderer.root, 'Diya: Present')).toBe(false);
    expect(submitButton(renderer.root).props.disabled).toBe(true);

    // Marking both again saves onto the new date, and only the new date.
    attendanceApi.markSectionAttendance.mockResolvedValue({});
    await act(async () => {
      (renderer.root.findByProps({ accessibilityLabel: 'Aarav: Present' }).props.onPress as () => void)();
      (renderer.root.findByProps({ accessibilityLabel: 'Diya: Late' }).props.onPress as () => void)();
    });
    await act(async () => {
      (submitButton(renderer.root).props.onPress as () => void)();
    });
    await flush();
    expect(attendanceApi.markSectionAttendance).toHaveBeenCalledTimes(1);
    expect(attendanceApi.markSectionAttendance).toHaveBeenCalledWith('school-1', 'sec-1', {
      date: '2026-12-09',
      teacherId: 'emp-1',
      records: [
        { studentId: 's1', status: 'PRESENT' },
        { studentId: 's2', status: 'LATE' },
      ],
    });
  });
});
