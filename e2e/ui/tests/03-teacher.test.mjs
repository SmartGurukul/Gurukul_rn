// UI-TCH: a class teacher's day - attendance, marks, report cards, timetable, messaging parents.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { newPage, closeBrowser } from '../helpers.mjs';
import { F } from '../fixture.mjs';

after(closeBrowser);

async function teacher(t) {
  const ui = await newPage(t);
  await ui.login(F.teacher.phone);
  await ui.see(`Welcome, ${F.teacher.name}`);
  return ui;
}

test('UI-TCH-01 class attendance: mark everyone present and submit', async (t) => {
  const ui = await teacher(t);
  await ui.tap('Classes', { nth: 0 });
  await ui.tap(F.teacher.section);
  await ui.tap('Attendance');
  // "Mark all present" is inactive once everyone already has a status (a re-run the same day).
  const markAll = ui.page.getByText('Mark all present', { exact: true }).filter({ visible: true }).first();
  await markAll.waitFor();
  await markAll.click({ timeout: 3000 }).catch(() => {});
  await ui.see(/\d+ of \d+ marked/);
  await ui.tap('Submit attendance');
  await ui.see(/saved|submitted|updated/i);
  assert.deepEqual(ui.errors, []);
});

test('UI-TCH-02 self check-in screen opens (GPS check-in itself needs the Android app)', async (t) => {
  const ui = await teacher(t);
  await ui.tap('Mark My Attendance');
  await ui.see(/check in|attendance/i);
});

test('UI-TCH-03 my timetable shows the week', async (t) => {
  const ui = await teacher(t);
  await ui.tap('My Timetable');
  await ui.see('My Timetable');
  await ui.see(/\d+ periods/);
  await ui.see('Mathematics');
  await ui.tap('Week');
  await ui.see('Mathematics');
});

test('UI-TCH-04 enter marks for an assessment and save', async (t) => {
  const ui = await teacher(t);
  await ui.tap('Classes', { nth: 0 });
  await ui.tap(F.teacher.section);
  await ui.tap('Assessments');
  await ui.tap('Unit Test 4 - Mathematics');
  await ui.tap('Enter results');
  const inputs = ui.page.locator('input:visible:not([readonly])');
  assert.ok((await inputs.count()) >= 3, 'one marks field per student');
  await inputs.nth(0).fill('22');
  await ui.tap('Save results');
  await ui.see(/saved/i);
});

test('UI-TCH-05 class marks grid and report-card publish check open for the class teacher', async (t) => {
  const ui = await teacher(t);
  await ui.tap('Classes', { nth: 0 });
  await ui.tap(F.teacher.section);
  await ui.tap('Class marks grid');
  await ui.see(F.student.name);
  await ui.back();
  await ui.tap('Publish report cards');
  await ui.see(/publish/i);
});

test('UI-TCH-06 message a parent from the app', async (t) => {
  const ui = await teacher(t);
  await ui.tapLabel('Messages');
  await ui.tap(F.student.name);
  const text = `E2E note ${Date.now()}`;
  await ui.fillNth(0, text);
  await ui.tap('Send');
  await ui.see(text);
});
