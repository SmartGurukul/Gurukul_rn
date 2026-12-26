// Shared helpers for the browser end-to-end suite. Plain Playwright + node:test, no extra deps.
import { chromium } from 'playwright';
import fs from 'node:fs';
import assert from 'node:assert/strict';

export const APP_URL = process.env.E2E_APP_URL || 'http://localhost:8081/app';
export const API_URL = process.env.E2E_API_URL || 'http://localhost:8080';
export const BACKEND_LOG = process.env.E2E_BACKEND_LOG || '';
export const OTP = process.env.E2E_OTP || '123456';
export const ARTIFACTS = process.env.E2E_ARTIFACTS || 'e2e-artifacts';

// Never run against a real server: the suite creates schools, students and payments.
for (const u of [APP_URL, API_URL]) {
  const host = new URL(u).hostname;
  if (!['localhost', '127.0.0.1'].includes(host)) {
    throw new Error(`E2E refuses to run against ${u}: localhost only (it writes data).`);
  }
}

let browser;
export async function getBrowser() {
  if (!browser) browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  return browser;
}
export async function closeBrowser() {
  if (browser) await browser.close();
  browser = undefined;
}

/** A fresh phone-sized page in IST with location granted. Collects page errors. */
export async function newPage(t) {
  const b = await getBrowser();
  const ctx = await b.newContext({
    viewport: { width: 412, height: 860 },
    timezoneId: 'Asia/Kolkata',
    locale: 'en-IN',
    geolocation: { latitude: 23.1766, longitude: 75.7886 },
    permissions: ['geolocation'],
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept().catch(() => {}));
  const ui = makeUi(page, errors);
  if (t) {
    t.after(async () => {
      if (t.passed === false || process.env.E2E_SCREENSHOTS) {
        fs.mkdirSync(ARTIFACTS, { recursive: true });
        await page.screenshot({ path: `${ARTIFACTS}/${t.name.replace(/[^\w-]+/g, '_').slice(0, 80)}.png` }).catch(() => {});
      }
      await ctx.close();
    });
  }
  await page.goto(APP_URL, { waitUntil: 'networkidle' });
  return ui;
}

function makeUi(page, errors) {
  const ui = {
    page,
    errors,
    /** Wait until text is visible (substring unless exact). */
    async see(text, { exact = false, timeout = 15000 } = {}) {
      const l = page.getByText(text, { exact }).filter({ visible: true }).first();
      await l.waitFor({ state: 'visible', timeout });
      return l;
    },
    async notSee(text, { exact = false, timeout = 3000 } = {}) {
      await page.getByText(text, { exact }).filter({ visible: true }).first().waitFor({ state: 'detached', timeout });
    },
    async tap(text, { exact = true, nth = 0, role } = {}) {
      const l = (role ? page.getByRole(role, { name: text, exact }) : page.getByText(text, { exact })).filter({ visible: true }).nth(nth);
      await l.scrollIntoViewIfNeeded();
      await l.click();
      await page.waitForTimeout(400);
    },
    async tapLabel(label) {
      await page.getByLabel(label, { exact: true }).filter({ visible: true }).last().click();
      await page.waitForTimeout(400);
    },
    async fillPlaceholder(ph, value) {
      const l = page.getByPlaceholder(ph, { exact: false }).filter({ visible: true }).last();
      await l.click();
      await l.fill(value);
    },
    /** nth visible input on the current screen (RN-web keeps earlier screens mounted but hidden). */
    async fillNth(i, value) {
      const inputs = page.locator('input:visible:not([readonly]), textarea:visible:not([readonly])');
      const l = inputs.nth(i);
      await l.click();
      await l.fill(value);
    },
    async back() {
      await page.getByLabel('Back', { exact: true }).filter({ visible: true }).last().click();
      await page.waitForTimeout(600);
    },
    async login(phone, code = OTP) {
      await ui.fillNth(0, phone);
      await ui.tap('Continue');
      await ui.see('Verify & sign in');
      await ui.fillNth(0, code);
      await ui.tap('Verify & sign in');
    },
    async passwordLogin(username, password) {
      await ui.tap('Sign in with username', { exact: false });
      await ui.fillPlaceholder('sername', username);
      await ui.fillPlaceholder('assword', password);
      await ui.tap('Sign in', { role: 'button' });
    },
  };
  return ui;
}

/** Latest school sign-up code the local backend logged for this phone (dev fallback, no WhatsApp). */
export async function signupCode(phone) {
  assert.ok(BACKEND_LOG, 'E2E_BACKEND_LOG must point at the backend log to read sign-up codes');
  for (let i = 0; i < 20; i++) {
    const lines = fs.readFileSync(BACKEND_LOG, 'utf8').split('\n').filter((l) => l.includes(`code for ${phone} is `));
    if (lines.length) return lines.at(-1).match(/is (\d+)/)[1];
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`no sign-up code logged for ${phone}`);
}

export async function api(method, path, { token, schoolId, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (schoolId) headers['X-School-Id'] = schoolId;
  const r = await fetch(API_URL + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let json;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: r.status, json, data: json && json.data };
}
