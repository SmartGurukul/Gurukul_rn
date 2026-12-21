import { firstSectionWithoutClassTeacher, nextSetupStep, setupComplete, setupSections, setupSteps, SETUP_STEP_ORDER } from '../utils/setupChecklist';

const teacher = { employeeType: 'TEACHING' as const, status: 'ACTIVE' };
const leftTeacher = { employeeType: 'TEACHING' as const, status: 'INACTIVE' };
const clerk = { employeeType: 'NON_TEACHING' as const, status: 'ACTIVE' };

const YEAR = '2026-27';
const assigned = { id: 'a', academicYear: YEAR, classTeacherId: 'e1' };
const unassigned = { id: 'u', academicYear: YEAR, classTeacherId: null };
const lastYearUnassigned = { id: 'old', academicYear: '2025-26', classTeacherId: null };

describe('setupSteps', () => {
  it('starts with everything open for a school that just registered', () => {
    const steps = setupSteps({ classSectionCount: 0, studentCount: 0, latitude: null }, [clerk], false, [], YEAR);
    expect(steps.map((s) => s.id)).toEqual(SETUP_STEP_ORDER);
    expect(steps.map((s) => s.done)).toEqual([false, false, false, false, false, false]);
    expect(nextSetupStep(steps)?.id).toBe('classes');
    expect(setupComplete(steps)).toBe(false);
  });

  it('puts the class-teacher step between teachers and location', () => {
    expect(SETUP_STEP_ORDER.indexOf('classTeachers')).toBe(SETUP_STEP_ORDER.indexOf('teachers') + 1);
    expect(SETUP_STEP_ORDER.indexOf('location')).toBe(SETUP_STEP_ORDER.indexOf('classTeachers') + 1);
  });

  it('treats nothing as done while the data has not loaded', () => {
    expect(setupSteps(null, null, false, null).every((s) => !s.done)).toBe(true);
  });

  it('counts only a current teaching employee as a teacher', () => {
    const school = { classSectionCount: 1, studentCount: 1, latitude: 23.1 };
    expect(setupSteps(school, [clerk, leftTeacher], true, [assigned], YEAR).find((s) => s.id === 'teachers')?.done).toBe(false);
    const steps = setupSteps(school, [clerk, teacher], true, [assigned], YEAR);
    expect(setupComplete(steps)).toBe(true);
    expect(nextSetupStep(steps)).toBeUndefined();
  });

  it('is done with class teachers only when every section of this year has one', () => {
    const school = { classSectionCount: 2, studentCount: 1, latitude: 23.1 };
    const step = (sections: (typeof assigned | typeof unassigned)[] | null) =>
      setupSteps(school, [teacher], true, sections, YEAR).find((s) => s.id === 'classTeachers')?.done;
    expect(step(null)).toBe(false);
    expect(step([])).toBe(false);
    expect(step([assigned, unassigned])).toBe(false);
    expect(step([assigned])).toBe(true);
    // Last year's unassigned section does not hold the school back.
    expect(step([assigned, lastYearUnassigned])).toBe(true);
    const steps = setupSteps(school, [teacher], true, [assigned, unassigned], YEAR);
    expect(nextSetupStep(steps)?.id).toBe('classTeachers');
  });
});

describe('class-teacher helpers', () => {
  it('falls back to every section when none carries this year', () => {
    expect(setupSections([lastYearUnassigned], YEAR)).toEqual([lastYearUnassigned]);
    expect(setupSections([assigned, lastYearUnassigned], YEAR)).toEqual([assigned]);
  });

  it('finds the first section of this year still without a class teacher', () => {
    expect(firstSectionWithoutClassTeacher([lastYearUnassigned, assigned, unassigned], YEAR)).toBe(unassigned);
    expect(firstSectionWithoutClassTeacher([assigned], YEAR)).toBeUndefined();
    expect(firstSectionWithoutClassTeacher(null, YEAR)).toBeUndefined();
  });
});
