import type { ClassSection, Employee, School } from '../api/types';
import { currentAcademicYear } from './classSetup';

export type SetupStepId = 'classes' | 'students' | 'teachers' | 'classTeachers' | 'location' | 'parents';

export const SETUP_STEP_ORDER: SetupStepId[] = ['classes', 'students', 'teachers', 'classTeachers', 'location', 'parents'];

type SectionForSetup = Pick<ClassSection, 'academicYear' | 'classTeacherId'>;

/**
 * The sections the "Class teachers" step is about: this academic year's, or - for a school whose
 * sections carry some other year label - all of them, so the step can still be finished.
 */
export function setupSections<T extends SectionForSetup>(sections: T[], academicYear: string = currentAcademicYear()): T[] {
  const current = sections.filter((cs) => cs.academicYear === academicYear);
  return current.length > 0 ? current : sections;
}

/** The first section that still has no class teacher - where the checklist row takes the principal. */
export function firstSectionWithoutClassTeacher<T extends SectionForSetup>(sections: T[] | null, academicYear?: string): T | undefined {
  return setupSections(sections ?? [], academicYear).find((cs) => !cs.classTeacherId);
}

export interface SetupStep {
  id: SetupStepId;
  done: boolean;
}

/**
 * What a newly registered school still has to do before it runs day to day, worked out from the
 * data the principal home loads. "Tell the parents" has no server-side trace (parents sign
 * in with the phone on the register), so the app remembers it locally once the share sheet opened.
 */
export function setupSteps(
  school: Pick<School, 'classSectionCount' | 'studentCount' | 'latitude'> | null,
  employees: Pick<Employee, 'employeeType' | 'status'>[] | null,
  parentsTold: boolean,
  classSections: SectionForSetup[] | null = null,
  academicYear?: string
): SetupStep[] {
  const hasTeacher = (employees ?? []).some((e) => e.employeeType === 'TEACHING' && e.status !== 'INACTIVE');
  // Only a section's class teacher (or the admin) can take its attendance, so a school is not
  // ready for day one until every section has one.
  const sections = setupSections(classSections ?? [], academicYear);
  const everySectionHasClassTeacher = sections.length > 0 && sections.every((cs) => !!cs.classTeacherId);
  return [
    { id: 'classes', done: (school?.classSectionCount ?? 0) > 0 },
    { id: 'students', done: (school?.studentCount ?? 0) > 0 },
    { id: 'teachers', done: hasTeacher },
    { id: 'classTeachers', done: everySectionHasClassTeacher },
    { id: 'location', done: school?.latitude != null },
    { id: 'parents', done: parentsTold },
  ];
}

export function setupComplete(steps: SetupStep[]): boolean {
  return steps.every((s) => s.done);
}

/** The first step still open - the one the card's main button goes to. */
export function nextSetupStep(steps: SetupStep[]): SetupStep | undefined {
  return steps.find((s) => !s.done);
}
