import { api } from './client';
import type { SectionResources, SyllabusChapterHidden, TeachingNow } from './types';

/** Everything the Resources screen shows for one class section, scoped by role on the server. */
export function getSectionResources(schoolId: string, sectionId: string) {
  return api.get<SectionResources>(`/api/v1/class-sections/${sectionId}/resources`, schoolId);
}

/** Teacher of that subject and class, or admin: hide a chapter the school does not teach, or show it again. */
export function setChapterHidden(schoolId: string, syllabusChapterId: string, hidden: boolean) {
  return api.patch<SyllabusChapterHidden>(`/api/v1/gamification/syllabus/chapters/${syllabusChapterId}`, { hidden }, schoolId);
}

/**
 * Teacher of that subject in that section, or admin: mark the chapter being taught in class now
 * (students then see it under "In class" on the tutor home). Null clears the mark.
 */
export function setTeachingNow(schoolId: string, sectionId: string, subjectId: string, chapterId: string | null) {
  return api.put<TeachingNow>(
    `/api/v1/class-sections/${sectionId}/subjects/${subjectId}/teaching-now`,
    { chapterId },
    schoolId,
  );
}
