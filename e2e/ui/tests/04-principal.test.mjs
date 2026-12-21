// UI-ADM: the principal running the school - staff attendance, students, timetables, events, reports.
import { test, after } from 'node:test';
import { newPage, closeBrowser } from '../helpers.mjs';
import { F } from '../fixture.mjs';

after(closeBrowser);

async function principal(t) {
  const ui = await newPage(t);
  await ui.login(F.principal.phone);
  await ui.see(`Welcome, ${F.principal.name}`);
  return ui;
}

test("UI-ADM-01 staff attendance shows today's roster", async (t) => {
  const ui = await principal(t);
  await ui.tap('Staff Attendance');
  await ui.see(F.teacher.name);
  await ui.see(/present/i);
});

test('UI-ADM-02 students list opens a student profile', async (t) => {
  const ui = await principal(t);
  await ui.tap('Students');
  await ui.tap('Manage student records and class-sections', { exact: false });
  await ui.see(F.student.name);
  await ui.tap(F.student.name);
  await ui.see(/Roll|Class/);
});

test('UI-ADM-03 class timetable for 7-A', async (t) => {
  const ui = await principal(t);
  await ui.tap('Academics', { exact: false });
  await ui.tap('Timetables', { exact: false });
  await ui.tap('Select class-section', { exact: false });
  await ui.tap('7 - A (', { exact: false });
  await ui.see('Mathematics');
});

test('UI-ADM-04 school events list shows the seeded event', async (t) => {
  const ui = await principal(t);
  await ui.tap('School Events', { exact: false });
  await ui.see('Annual Sports Day', { exact: false });
});

test('UI-ADM-05 attendance export report opens', async (t) => {
  const ui = await principal(t);
  await ui.tap('Reports', { exact: false });
  await ui.see(/Export Attendance|attendance/i);
});
