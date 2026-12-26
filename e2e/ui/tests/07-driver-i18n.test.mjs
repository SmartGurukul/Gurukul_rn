// UI-BUS and UI-I18N: a driver's trip, and switching the whole app to Hindi.
import { test, after } from 'node:test';
import { newPage, closeBrowser, OTP } from '../helpers.mjs';
import { F } from '../fixture.mjs';

after(closeBrowser);

test('UI-BUS-01 driver starts the trip to school and adds a child as they board', async (t) => {
  const ui = await newPage(t);
  await ui.login(F.driver.phone);
  await ui.see('Bus trips');
  const cont = ui.page.getByText('Continue ›', { exact: false });
  if (await cont.count()) {
    await cont.first().click();
  } else {
    await ui.tap('Trip to school');
    await ui.tap('Start trip');
  }
  await ui.fillPlaceholder("Type a child's name", 'Aarav');
  await ui.see('Who is boarding?');
  await ui.tap('+ Add');
  await ui.see(/[1-9]\d* on board/);
});

test('UI-I18N-01 switching to Hindi changes the sign-in screen and the home screen', async (t) => {
  const ui = await newPage(t);
  await ui.tap('EN');
  await ui.tap('हिन्दी');
  await ui.see('साइन इन करें');
  await ui.fillNth(0, F.teacher.phone);
  await ui.tap('आगे बढ़ें');
  await ui.page.locator('input:visible:not([readonly])').first().waitFor();
  await ui.fillNth(0, OTP);
  await ui.tap('सत्यापित करें और साइन इन करें');
  await ui.see(F.teacher.name, { exact: false });
  await ui.see(/[\u0900-\u097F]{3,}/);
});
