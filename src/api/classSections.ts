import { api } from './client';
import type { ClassSection, ClassSectionRequest, Student } from './types';

export function listClassSections(schoolId: string) {
  return api.get<ClassSection[]>('/api/v1/class-sections', schoolId);
}

export function createClassSection(schoolId: string, req: ClassSectionRequest) {
  return api.post<ClassSection>('/api/v1/class-sections', req, schoolId);
}

export function listStudentsInClassSection(schoolId: string, classSectionId: string) {
  return api.get<Student[]>(`/api/v1/class-sections/${classSectionId}/students`, schoolId);
}

export function listClassNames(schoolId: string) {
  return api.get<string[]>('/api/v1/class-sections/classes', schoolId);
}

export function listSectionsByClass(schoolId: string, className: string) {
  return api.get<ClassSection[]>(`/api/v1/class-sections/by-class?className=${encodeURIComponent(className)}`, schoolId);
}

export function getClassSection(schoolId: string, id: string) {
  return api.get<ClassSection>(`/api/v1/class-sections/${id}`, schoolId);
}

/**
 * Makes an employee the section's class teacher (admin only on the server). A teacher can be the
 * class teacher of one section per academic year; the server answers 400 otherwise.
 */
export function assignClassTeacher(schoolId: string, classSectionId: string, teacherId: string) {
  return api.patch<ClassSection>(`/api/v1/class-sections/${classSectionId}/class-teacher`, { teacherId }, schoolId);
}
