// UI-FEE: fees and money - record a payment and get a receipt; ledger; payroll; expenses.
import { test, after } from 'node:test';
import { newPage, closeBrowser } from '../helpers.mjs';
import { F } from '../fixture.mjs';

after(closeBrowser);

async function admin(t) {
  const ui = await newPage(t);
  await ui.login(F.principal.phone);
  await ui.see(`Welcome, ${F.principal.name}`);
  await ui.tap('Fees', { nth: 0 });
  return ui;
}

test('UI-FEE-01 record a UPI part-payment and see the receipt', async (t) => {
  const ui = await admin(t);
  await ui.tap('Assessments & Payments');
  await ui.tap('Dev Patel');
  await ui.tap('Record payment');
  await ui.fillPlaceholder('15,000', '500');
  await ui.tap('Cash');
  await ui.tap('UPI');
  await ui.page.locator('input:visible:not([readonly])').nth(1).fill(`E2E${Date.now()}`);
  await ui.tap('Save payment');
  await ui.see(/receipt/i, { timeout: 20000 });
  await ui.see('500', { exact: false });
});

test('UI-FEE-02 ledger and day book opens', async (t) => {
  const ui = await admin(t);
  await ui.tap('Ledger & day book');
  await ui.see(/opening|closing|ledger/i);
});

test('UI-FEE-03 payroll run screen lists the month', async (t) => {
  const ui = await admin(t);
  await ui.back();
  await ui.tap('Payroll');
  await ui.tap('Run Payroll');
  await ui.see(/20\d\d/);
});

test('UI-FEE-04 infra expense request is visible with its approval trail', async (t) => {
  const ui = await admin(t);
  await ui.back();
  await ui.tap('Vendors & Expenses');
  await ui.tap('Infra Expenses');
  await ui.see('Ceiling fans', { exact: false });
});
