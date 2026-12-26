// UI-ONB: a brand-new school registers itself and works through the setup checklist, as a principal would.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { newPage, closeBrowser, signupCode } from '../helpers.mjs';

after(closeBrowser);

const suffix = String(Date.now()).slice(-6);
const SCHOOL = `Green Valley School ${suffix}`;
const PHONE = `98${String(Date.now()).slice(-8)}`;

test('UI-ONB new school: register, classes, student import, teachers, location', async (t) => {
  const ui = await newPage(t);

  await t.test('UI-ONB-01 register the school with a WhatsApp code; the principal becomes its first admin', async () => {
    await ui.tap('Register your school');
    await ui.fillNth(0, SCHOOL);
    await ui.fillNth(1, 'Indore');
    await ui.fillNth(2, 'Madhya Pradesh');
    await ui.fillNth(3, '452001');
    await ui.tap('Next');
    await ui.fillNth(0, 'Mr. Vikram Singh');
    await ui.fillNth(1, PHONE);
    await ui.tap('Send me a code');
    const code = await signupCode(PHONE);
    await ui.fillNth(0, code);
    await ui.tap('Create my school');
    await ui.see('Add classes and sections', { timeout: 30000 });
    await ui.see(SCHOOL);
  });

  await t.test('UI-ONB-02 create classes 6, 7 and 8 in one go', async () => {
    await ui.tap('Add classes and sections');
    for (const c of ['6', '7', '8']) await ui.tap(c);
    await ui.tap('Create 3 class-sections');
    await ui.see('Import your student register');
  });

  await t.test('UI-ONB-03 paste a register: a bad row is flagged before anything is saved, the rest import', async () => {
    await ui.tap('Import your student register');
    await ui.fillNth(0, [
      'Name\tClass\tSection\tGender\tDate of birth\tParent name\tParent mobile',
      'Riya Malviya\t6\tA\tF\t12/04/2014\tSanjay Malviya\t9999911101',
      'Kabir Rathore\t7\tA\tM\t03/09/2013\tDeepak Rathore\t9999911102',
      'Bad Date Child\t7\tA\tM\t31/02/2013\tSomeone\t9999911109',
      'Ananya Tiwari\t8\tA\tF\t21/01/2012\tManoj Tiwari\t9999911103',
    ].join('\n'));
    await ui.see('Import 3 students');
    await ui.tap('Import 3 students');
    await ui.tap('Done');
  });

  await t.test('UI-ONB-04 add two teachers with a name and mobile', async () => {
    await ui.tap('Add your teachers');
    await ui.fillNth(0, 'Sunita Rao');
    await ui.fillNth(1, `97${suffix}01`);
    await ui.fillNth(2, 'Arjun Mehra');
    await ui.fillNth(3, `97${suffix}02`);
    await ui.tap('Add 2 teachers');
    await ui.see("Set the school's location");
  });

  await t.test("UI-ONB-05 set the school's location from the phone's GPS", async () => {
    await ui.tap("Set the school's location");
    await ui.tap('📍 Use my current location');
    await ui.tap('Save location');
    await ui.see('School location updated.');
    await ui.back();
    await ui.see('Tell parents how to sign in');
  });

  await t.test('UI-ONB-06 the dashboard shows the imported students and no page errors', async () => {
    await ui.page.goto(ui.page.url().split('#')[0], { waitUntil: 'networkidle' });
    await ui.see(SCHOOL);
    await ui.see('students');
    const body = await ui.page.locator('body').innerText();
    assert.match(body, /students\s*\n?\s*3\b/, 'dashboard should count the 3 imported students');
    await ui.see('4 of 5 done');
    assert.deepEqual(ui.errors, []);
  });
});
