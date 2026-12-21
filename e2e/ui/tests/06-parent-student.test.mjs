// UI-PAR: what a family sees - attendance calendar, fees, report card, messages, second child.
import { test, after } from 'node:test';
import { newPage, closeBrowser } from '../helpers.mjs';
import { F } from '../fixture.mjs';

after(closeBrowser);

async function parentAs(t, child) {
  const ui = await newPage(t);
  await ui.login(F.parent.phone);
  await ui.tap(child);
  await ui.see(`Welcome, ${child}`);
  return ui;
}

test('UI-PAR-01 attendance calendar opens for the child', async (t) => {
  const ui = await parentAs(t, F.parent.children[0]);
  await ui.tap('View Attendance');
  await ui.see(/present|absent|attendance/i);
});

test('UI-PAR-02 fees tab shows the bill and what is due', async (t) => {
  const ui = await parentAs(t, F.parent.children[0]);
  await ui.tapLabel('Fees');
  await ui.see('₹', { exact: false });
});

test('UI-PAR-03 report card opens', async (t) => {
  const ui = await parentAs(t, F.parent.children[0]);
  await ui.tap('Report Card');
  await ui.see(/term|grade|report/i);
});

test("UI-PAR-04 messages tab shows the teacher's conversation", async (t) => {
  const ui = await parentAs(t, F.parent.children[0]);
  await ui.tapLabel('Messages');
  await ui.see(F.teacher.name, { exact: false });
});

test('UI-PAR-05 the second child has their own class', async (t) => {
  const ui = await parentAs(t, F.parent.children[1]);
  await ui.tap('My Class');
  await ui.see(/6\s*-?\s*A/);
});

test('UI-STU-01 a student sees the game hub with XP', async (t) => {
  const ui = await parentAs(t, F.parent.children[0]);
  await ui.tap('Game Hub');
  await ui.see(/XP/);
});
