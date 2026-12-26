import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Tracks whether a student has started learning with the AI Tutor at least once, per student, on this
 * device. Drives the first-login activation nudge on the home screen: new users log in but often do
 * nothing, so we show a prompt into the tutor until they engage once. Local-only and best-effort — a
 * read that throws (private mode, cleared data) simply means "not started yet", so the nudge shows.
 */
function key(studentId: string): string {
  return `activation:tutorStarted:${studentId}`;
}

export async function isTutorStarted(studentId: string): Promise<boolean> {
  if (!studentId) return true; // no id → nothing to nudge
  try {
    return (await AsyncStorage.getItem(key(studentId))) === '1';
  } catch {
    return false;
  }
}

export async function markTutorStarted(studentId: string): Promise<void> {
  if (!studentId) return;
  try {
    await AsyncStorage.setItem(key(studentId), '1');
  } catch {
    // best-effort; the nudge reappearing is harmless
  }
}
