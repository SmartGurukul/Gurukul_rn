// UI-AUTH: sign-in for every role, and the error paths a new school's users hit first.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { newPage, closeBrowser } from '../helpers.mjs';
import { F } from '../fixture.mjs';

after(closeBrowser);

test('UI-AUTH-01 principal signs in with a WhatsApp code and lands on the dashboard', async (t) => {
  const ui = await newPage(t);
  await ui.login(F.principal.phone);
  await ui.see(`Welcome, ${F.principal.name}`);
  await ui.see(F.school);
  await ui.see('All tools');
  assert.deepEqual(ui.errors, []);
});

test('UI-AUTH-02 teacher signs in and sees teacher quick actions, not admin tools', async (t) => {
  const ui = await newPage(t);
  await ui.login(F.teacher.phone);
  await ui.see(`Welcome, ${F.teacher.name}`);
  await ui.see('Mark My Attendance');
  await ui.see('My Timetable');
  assert.equal(await ui.page.getByText('All tools', { exact: true }).count(), 0, 'teacher must not see admin tools');
});

test('UI-AUTH-03 parent with two children picks a child profile', async (t) => {
  const ui = await newPage(t);
  await ui.login(F.parent.phone);
  await ui.see("Who's using the app?");
  for (const c of F.parent.children) await ui.see(c);
  await ui.tap(F.parent.children[0]);
  await ui.see(`Welcome, ${F.parent.children[0]}`);
  await ui.see('View Attendance');
});

test('UI-AUTH-04 student signs in with username and password', async (t) => {
  const ui = await newPage(t);
  await ui.fillNth(0, F.parent.phone);
  await ui.tap('Continue');
  await ui.see('Verify & sign in');
  await ui.tap('Sign in with username & password instead');
  await ui.see('Sign in to continue');
  await ui.fillNth(0, F.student.username);
  await ui.fillNth(1, F.student.password);
  await ui.tap('Sign in', { nth: 0 });
  await ui.see(`Welcome, ${F.student.name}`);
});

test('UI-AUTH-05 wrong password is refused with a message', async (t) => {
  const ui = await newPage(t);
  await ui.fillNth(0, F.parent.phone);
  await ui.tap('Continue');
  await ui.tap('Sign in with username & password instead');
  await ui.fillNth(0, F.student.username);
  await ui.fillNth(1, 'not-the-password');
  await ui.tap('Sign in', { nth: 0 });
  await ui.see('Sign in to continue');
  await ui.see(/invalid|incorrect|wrong/i);
});

test('UI-AUTH-06 driver signs in to the bus-trip screen', async (t) => {
  const ui = await newPage(t);
  await ui.login(F.driver.phone);
  await ui.see('Bus trips');
  await ui.see('Trip to school');
  await ui.see('Trip home');
});

test('UI-AUTH-07 a wrong code is refused and the user stays on the code step', async (t) => {
  const ui = await newPage(t);
  await ui.login(F.teacher.phone, '000000');
  await ui.see('Invalid or expired OTP');
  await ui.see('Verify & sign in');
});

test('UI-AUTH-08 an unregistered number is told to ask the school', async (t) => {
  const ui = await newPage(t);
  await ui.fillNth(0, '9999900077');
  await ui.tap('Continue');
  await ui.see("isn't registered with any school");
});

test('UI-AUTH-09 log out returns to sign-in, and the session is gone after reload', async (t) => {
  const ui = await newPage(t);
  await ui.login(F.driver.phone);
  await ui.see('Bus trips');
  await ui.tap('Log out');
  await ui.see('Enter the phone number your school has on file');
  await ui.page.reload({ waitUntil: 'networkidle' });
  await ui.see('Enter the phone number your school has on file');
});
