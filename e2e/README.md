# End-to-end tests (browser)

Drives the real web build of the app (the same code as the phone app, exported with `expo export --platform web`)
against a throwaway **local** backend, the way principals, teachers, parents, students and drivers use it.

## Run

```bash
# from Gurukul_rn, with a Gurukul_bk checkout next to it
BACKEND_DIR=../Gurukul_bk e2e/run-local.sh
# or with a jar you already built
BACKEND_JAR=/path/to/gurukul-backend-0.0.1-SNAPSHOT.jar e2e/run-local.sh
```

Needs Java 25, Node 22, Python 3 with `requests`, and Chromium for Playwright 1.63 (`npx playwright install chromium`
once, inside `e2e/ui`). The script:

1. starts the backend with the `local` profile (in-memory H2) and the OTP test bypass for the fictional phones
   9999900001-09 (code `123456`); the school sign-up code is read from the backend log, as no WhatsApp is sent locally;
2. seeds the fictional **Sunrise Public School** (`e2e/seed/seed.py`, then today's staff check-ins with `today.py`);
3. exports the web app pointed at that backend and serves it on http://localhost:8081/app;
4. runs every file in `e2e/ui/tests` in order with `node --test`, writing `e2e/ui/e2e-artifacts/junit.xml` and a
   screenshot of every failing test.

**Localhost only.** The helpers and the seed refuse any other host: the suite creates schools, students and payments.
Everyone in the seed is invented.

Against a stack that is already running: `cd e2e/ui && E2E_BACKEND_LOG=/path/to/backend.log npm test`
(`E2E_APP_URL` and `E2E_API_URL` default to localhost:8081/app and :8080; `E2E_SCREENSHOTS=1` keeps a screenshot of
every test).

## What it covers

Every role's first sign-in, a brand-new school's self-onboarding, and each role's everyday work.

| ID | Checks | File |
|---|---|---|
| UI-AUTH-01 | principal signs in with a WhatsApp code and lands on the dashboard | `01-auth.test.mjs` |
| UI-AUTH-02 | teacher signs in and sees teacher quick actions, not admin tools | `01-auth.test.mjs` |
| UI-AUTH-03 | parent with two children picks a child profile | `01-auth.test.mjs` |
| UI-AUTH-04 | student signs in with username and password | `01-auth.test.mjs` |
| UI-AUTH-05 | wrong password is refused with a message | `01-auth.test.mjs` |
| UI-AUTH-06 | driver signs in to the bus-trip screen | `01-auth.test.mjs` |
| UI-AUTH-07 | a wrong code is refused and the user stays on the code step | `01-auth.test.mjs` |
| UI-AUTH-08 | an unregistered number is told to ask the school | `01-auth.test.mjs` |
| UI-AUTH-09 | log out returns to sign-in, and the session is gone after reload | `01-auth.test.mjs` |
| UI-ONB | new school: register, classes, student import, teachers, location | `02-onboarding.test.mjs` |
| UI-ONB-01 | register the school with a WhatsApp code; the principal becomes its first admin | `02-onboarding.test.mjs` |
| UI-ONB-02 | create classes 6, 7 and 8 in one go | `02-onboarding.test.mjs` |
| UI-ONB-03 | paste a register: a bad row is flagged before anything is saved, the rest import | `02-onboarding.test.mjs` |
| UI-ONB-04 | add two teachers with a name and mobile | `02-onboarding.test.mjs` |
| UI-ONB-06 | the dashboard shows the imported students and no page errors | `02-onboarding.test.mjs` |
| UI-TCH-01 | class attendance: mark everyone present and submit | `03-teacher.test.mjs` |
| UI-TCH-02 | self check-in screen opens (GPS check-in itself needs the Android app) | `03-teacher.test.mjs` |
| UI-TCH-03 | my timetable shows the week | `03-teacher.test.mjs` |
| UI-TCH-04 | enter marks for an assessment and save | `03-teacher.test.mjs` |
| UI-TCH-05 | class marks grid and report-card publish check open for the class teacher | `03-teacher.test.mjs` |
| UI-TCH-06 | message a parent from the app | `03-teacher.test.mjs` |
| UI-ADM-02 | students list opens a student profile | `04-principal.test.mjs` |
| UI-ADM-03 | class timetable for 7-A | `04-principal.test.mjs` |
| UI-ADM-04 | school events list shows the seeded event | `04-principal.test.mjs` |
| UI-ADM-05 | attendance export report opens | `04-principal.test.mjs` |
| UI-FEE-01 | record a UPI part-payment and see the receipt | `05-fees.test.mjs` |
| UI-FEE-02 | ledger and day book opens | `05-fees.test.mjs` |
| UI-FEE-03 | payroll run screen lists the month | `05-fees.test.mjs` |
| UI-FEE-04 | infra expense request is visible with its approval trail | `05-fees.test.mjs` |
| UI-PAR-01 | attendance calendar opens for the child | `06-parent-student.test.mjs` |
| UI-PAR-02 | fees tab shows the bill and what is due | `06-parent-student.test.mjs` |
| UI-PAR-03 | report card opens | `06-parent-student.test.mjs` |
| UI-PAR-05 | the second child has their own class | `06-parent-student.test.mjs` |
| UI-STU-01 | a student sees the game hub with XP | `06-parent-student.test.mjs` |
| UI-BUS-01 | driver starts the trip to school and adds a child as they board | `07-driver-i18n.test.mjs` |
| UI-I18N-01 | switching to Hindi changes the sign-in screen and the home screen | `07-driver-i18n.test.mjs` |

Not covered in the browser (they need the Android build or real services, and are in the device checklist in
`gurukul-workspace/docs/testing/LAUNCH_TEST_PLAN.md`): GPS self check-in (the web refuses it on purpose, there
are no device checks), push notifications, camera/QR scanning, file downloads, real WhatsApp delivery, the AI tutor's
voice.

## Writing tests

- `helpers.mjs` gives `newPage(t)`, `ui.login(phone)`, `ui.see(text|regex)`, `ui.tap(text)`, `ui.fillNth(i)`,
  `ui.fillPlaceholder`, `ui.tapLabel`, `ui.back()`. React Native Web keeps earlier screens mounted but hidden, so
  every lookup is limited to visible elements.
- People and names the tests rely on live in `fixture.mjs`, matching `seed/seed.py`.
- Assert on what the user sees (text, counts), and keep tests independent: each one signs in on its own page.
