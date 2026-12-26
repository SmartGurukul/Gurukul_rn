import { getMyChildren } from '../api/parents';
import { isOwnAbsenceAlert, isTargetShowing, notificationTarget } from '../utils/notificationRouting';
import { openNotificationTarget } from '../utils/openNotificationTarget';

jest.mock('../api/parents', () => ({ getMyChildren: jest.fn() }));

describe('notificationTarget', () => {
  it('opens the child attendance history for a parent absence alert', () => {
    expect(notificationTarget({ type: 'ABSENCE_ALERT', studentId: 's1', date: '2026-09-29' }, 'PARENT')).toEqual({
      screen: 'AttendanceHistory',
      studentId: 's1',
    });
  });

  it('opens the child fee screen for a parent fee-due alert', () => {
    expect(notificationTarget({ type: 'FEE_DUE', studentId: 's1', assessmentId: 'a1' }, 'PARENT')).toEqual({
      screen: 'ChildFees',
      studentId: 's1',
    });
  });

  it("opens a student's own fees for a fee-due alert sent to their login", () => {
    expect(notificationTarget({ type: 'FEE_DUE', studentId: 's1', assessmentId: 'a1' }, 'STUDENT')).toEqual({
      screen: 'MyFees',
    });
    // The student's own login needs no child id to find the screen.
    expect(notificationTarget({ type: 'FEE_DUE' }, 'STUDENT')).toEqual({ screen: 'MyFees' });
  });

  it('ignores child alerts without a studentId or for non-parents', () => {
    expect(notificationTarget({ type: 'FEE_DUE' }, 'PARENT')).toBeNull();
    expect(notificationTarget({ type: 'FEE_DUE', studentId: 's1' }, 'TEACHER')).toBeNull();
    expect(notificationTarget({ type: 'FEE_DUE', studentId: 's1' }, 'ADMIN')).toBeNull();
    expect(notificationTarget({ type: 'ABSENCE_ALERT', studentId: 's1' }, 'TEACHER')).toBeNull();
  });

  it('opens announcements for parents only, messages for everyone', () => {
    expect(notificationTarget({ type: 'ANNOUNCEMENT' }, 'PARENT')).toEqual({ screen: 'Announcements' });
    expect(notificationTarget({ type: 'ANNOUNCEMENT' }, 'STUDENT')).toBeNull();
    expect(notificationTarget({ type: 'NEW_MESSAGE', conversationId: 'c1' }, 'PARENT')).toEqual({
      screen: 'ConversationsList',
    });
  });

  it('opens the bus map for families and the transport screen for admins', () => {
    const bus = { type: 'BUS_TRIP', event: 'BOARDED', tripId: 't1', studentId: 's1' };
    expect(notificationTarget(bus, 'PARENT')).toEqual({ screen: 'MyBus' });
    expect(notificationTarget(bus, 'STUDENT')).toEqual({ screen: 'MyBus' });
    expect(notificationTarget({ ...bus, event: 'AUTO_ENDED' }, 'ADMIN')).toEqual({ screen: 'TransportHub' });
    expect(notificationTarget(bus, 'TEACHER')).toBeNull();
  });

  it('opens the companion home for a student tutor reminder only', () => {
    const reminder = { type: 'TUTOR_REMINDER', studentId: 's1' };
    expect(notificationTarget(reminder, 'STUDENT')).toEqual({ screen: 'TutorHome' });
    for (const role of ['PARENT', 'TEACHER', 'ADMIN']) {
      expect(notificationTarget(reminder, role)).toBeNull();
    }
  });

  it('returns null for unknown or missing payloads', () => {
    expect(notificationTarget(undefined, 'PARENT')).toBeNull();
    expect(notificationTarget({ type: 'SOMETHING_NEW' }, 'PARENT')).toBeNull();
  });

  it("opens the named child's report card for that term and class for a parent", () => {
    const published = { type: 'REPORT_CARD_PUBLISHED', sectionId: 'sec1', term: 'Term 1', studentId: 's1' };
    expect(notificationTarget(published, 'PARENT')).toEqual({
      screen: 'ReportCard',
      studentId: 's1',
      term: 'Term 1',
      sectionId: 'sec1',
    });
    // An alert without a section still opens the term; the server then picks the class.
    expect(notificationTarget({ ...published, sectionId: undefined }, 'PARENT')).toEqual({
      screen: 'ReportCard',
      studentId: 's1',
      term: 'Term 1',
    });
  });

  it('ignores a report-card alert without a studentId, or for a student', () => {
    expect(notificationTarget({ type: 'REPORT_CARD_PUBLISHED', sectionId: 'sec1', term: 'Term 1' }, 'PARENT')).toBeNull();
    // A student's copy has no studentId; even with one, students have no inbox route here.
    expect(notificationTarget({ type: 'REPORT_CARD_PUBLISHED', sectionId: 'sec1', term: 'Term 1' }, 'STUDENT')).toBeNull();
    expect(
      notificationTarget({ type: 'REPORT_CARD_PUBLISHED', term: 'Term 1', studentId: 's1' }, 'STUDENT')
    ).toBeNull();
  });

  it("opens a staff member's payslip for a salary-paid alert", () => {
    const paid = { type: 'SALARY_PAID', payrollLineId: 'line1', month: '6', year: '2026' };
    expect(notificationTarget(paid, 'TEACHER')).toEqual({ screen: 'PayslipDetail', payrollLineId: 'line1' });
    expect(notificationTarget(paid, 'ADMIN')).toEqual({ screen: 'PayslipDetail', payrollLineId: 'line1' });
  });

  it('ignores a salary-paid alert for roles without a payslip screen, or without a line', () => {
    const paid = { type: 'SALARY_PAID', payrollLineId: 'line1', month: '6', year: '2026' };
    // Drivers get the push too, but their app has no payslip screen yet: the tap just opens the app.
    expect(notificationTarget(paid, 'DRIVER')).toBeNull();
    expect(notificationTarget(paid, 'STUDENT')).toBeNull();
    expect(notificationTarget(paid, 'PARENT')).toBeNull();
    expect(notificationTarget({ type: 'SALARY_PAID', month: '6', year: '2026' }, 'TEACHER')).toBeNull();
    expect(notificationTarget({ type: 'SALARY_PAID', payrollLineId: '' }, 'ADMIN')).toBeNull();
    expect(notificationTarget({ type: 'SALARY_PAID', payrollLineId: 7 }, 'ADMIN')).toBeNull();
  });

  it('opens the timetable on the date of a timetable change for teachers, admins and students', () => {
    const change = {
      type: 'TIMETABLE_CHANGE',
      sectionId: 'sec1',
      date: '2026-10-14',
      periodNumber: '3',
      overrideId: 'o1',
      action: 'CREATED',
    };
    for (const role of ['TEACHER', 'ADMIN', 'STUDENT']) {
      expect(notificationTarget(change, role)).toEqual({ screen: 'MyTimetable', date: '2026-10-14' });
    }
  });

  it('sends parents and drivers nowhere for a timetable change', () => {
    const change = { type: 'TIMETABLE_CHANGE', sectionId: 'sec1', date: '2026-10-14' };
    expect(notificationTarget(change, 'PARENT')).toBeNull();
    expect(notificationTarget(change, 'DRIVER')).toBeNull();
  });

  it('opens the timetable without a date when the date is missing or malformed', () => {
    expect(notificationTarget({ type: 'TIMETABLE_CHANGE' }, 'TEACHER')).toEqual({ screen: 'MyTimetable' });
    expect(notificationTarget({ type: 'TIMETABLE_CHANGE', date: '14/10/2026' }, 'STUDENT')).toEqual({ screen: 'MyTimetable' });
    expect(notificationTarget({ type: 'TIMETABLE_CHANGE', date: '2026-02-30' }, 'ADMIN')).toEqual({ screen: 'MyTimetable' });
    expect(notificationTarget({ type: 'TIMETABLE_CHANGE', date: 20261014 }, 'TEACHER')).toEqual({ screen: 'MyTimetable' });
  });

  it('opens the helpdesk chat for a waiting bot proposal, for admins only', () => {
    const ready = { type: 'BOT_ACTION_READY', conversationId: 'c1', actionId: 'a1' };
    expect(notificationTarget(ready, 'ADMIN')).toEqual({ screen: 'HelpdeskBot' });
    // Only the admin who asked is sent it; any other role's tap just opens the app.
    for (const role of ['TEACHER', 'STUDENT', 'PARENT', 'DRIVER']) {
      expect(notificationTarget(ready, role)).toBeNull();
    }
    expect(notificationTarget({ type: 'BOT_ACTION_READY' }, 'ADMIN')).toEqual({ screen: 'HelpdeskBot' });
  });

  it("opens the AI misuse log when someone's AI help was paused, for admins only", () => {
    const paused = { type: 'AI_MISUSE_PAUSED', pauseId: '9d1c2b3a-0000-4000-8000-000000000001' };
    // The pause's id opens "Paused now", and reloads the log when it's already open.
    expect(notificationTarget(paused, 'ADMIN')).toEqual({
      screen: 'AiMisuseLog',
      pauseId: '9d1c2b3a-0000-4000-8000-000000000001',
    });
    // The push names no one, and only admins have the log: any other role's tap just opens the app.
    for (const role of ['TEACHER', 'STUDENT', 'PARENT', 'DRIVER']) {
      expect(notificationTarget(paused, role)).toBeNull();
    }
    expect(notificationTarget({ type: 'AI_MISUSE_PAUSED' }, 'ADMIN')).toEqual({ screen: 'AiMisuseLog' });
    expect(notificationTarget({ type: 'AI_MISUSE_PAUSED', pauseId: '' }, 'ADMIN')).toEqual({ screen: 'AiMisuseLog' });
    expect(notificationTarget({ type: 'AI_MISUSE_PAUSED', pauseId: 7 }, 'ADMIN')).toEqual({ screen: 'AiMisuseLog' });
  });

  it('drops a report-card term that is not a string', () => {
    expect(notificationTarget({ type: 'REPORT_CARD_PUBLISHED', term: 2, studentId: 's1' }, 'PARENT')).toEqual({
      screen: 'ReportCard',
      studentId: 's1',
    });
    expect(notificationTarget({ type: 'REPORT_CARD_PUBLISHED', studentId: 's1' }, 'PARENT')).toEqual({
      screen: 'ReportCard',
      studentId: 's1',
    });
  });
});

describe('isOwnAbsenceAlert', () => {
  const alert = { type: 'ABSENCE_ALERT', studentId: 'me', date: '2026-10-14' };

  it("is true for a student's own absence alert", () => {
    expect(isOwnAbsenceAlert(alert, 'STUDENT', 'me')).toBe(true);
  });

  it("is false for a sibling's alert, after the phone switched to another profile", () => {
    expect(isOwnAbsenceAlert({ ...alert, studentId: 'sibling' }, 'STUDENT', 'me')).toBe(false);
  });

  it('is false without a usable studentId', () => {
    expect(isOwnAbsenceAlert({ type: 'ABSENCE_ALERT', date: '2026-10-14' }, 'STUDENT', 'me')).toBe(false);
    expect(isOwnAbsenceAlert({ ...alert, studentId: 7 }, 'STUDENT', '7')).toBe(false);
    expect(isOwnAbsenceAlert({ ...alert, studentId: '' }, 'STUDENT', '')).toBe(false);
  });

  it('is false for parents and staff, whose taps go through notificationTarget', () => {
    for (const ownerType of ['PARENT', 'TEACHER', 'EMPLOYEE', 'ADMIN']) {
      expect(isOwnAbsenceAlert(alert, ownerType, 'me')).toBe(false);
    }
  });

  it('is false for any other kind of alert, or none', () => {
    expect(isOwnAbsenceAlert({ type: 'FEE_DUE', studentId: 'me' }, 'STUDENT', 'me')).toBe(false);
    expect(isOwnAbsenceAlert(undefined, 'STUDENT', 'me')).toBe(false);
    expect(isOwnAbsenceAlert(null, 'STUDENT', 'me')).toBe(false);
  });

  it("leaves a parent's absence-alert routing as it was", () => {
    expect(notificationTarget(alert, 'PARENT')).toEqual({ screen: 'AttendanceHistory', studentId: 'me' });
    // The inbox has no student route for it: a student's tap is handled in usePushNotifications.
    expect(notificationTarget(alert, 'STUDENT')).toBeNull();
  });
});

describe('isTargetShowing', () => {
  const helpdesk = { screen: 'HelpdeskBot' } as const;

  it('leaves the helpdesk chat alone when it is already open', () => {
    const botChat = { name: 'ConversationThread', params: { conversationId: 'c1', title: 'Helpdesk', isBot: true } };
    expect(isTargetShowing(helpdesk, botChat)).toBe(true);
    // Still finding the conversation: navigating again would stack a second one.
    expect(isTargetShowing(helpdesk, { name: 'HelpdeskBot' })).toBe(true);
  });

  it('opens the helpdesk chat from anywhere else, a human chat included', () => {
    expect(isTargetShowing(helpdesk, { name: 'ConversationThread', params: { conversationId: 'c2', title: 'Ravi' } })).toBe(
      false
    );
    expect(isTargetShowing(helpdesk, { name: 'ConversationThread' })).toBe(false);
    expect(isTargetShowing(helpdesk, { name: 'Dashboard' })).toBe(false);
    expect(isTargetShowing(helpdesk, undefined)).toBe(false);
  });

  it('never skips other targets', () => {
    const botChat = { name: 'ConversationThread', params: { isBot: true } };
    expect(isTargetShowing({ screen: 'ConversationsList' }, botChat)).toBe(false);
    expect(isTargetShowing({ screen: 'MyTimetable' }, { name: 'MyTimetable' })).toBe(false);
  });
});

describe('openNotificationTarget', () => {
  const mockedGetMyChildren = getMyChildren as jest.MockedFunction<typeof getMyChildren>;
  const children = [{ id: 's1', name: 'Asha', classSectionId: 'sec1' }, { id: 's2', name: 'Ravi', classSectionId: 'sec2' }];

  beforeEach(() => {
    mockedGetMyChildren.mockReset();
    mockedGetMyChildren.mockResolvedValue(children as unknown as Awaited<ReturnType<typeof getMyChildren>>);
  });

  it("opens a linked child's report card at the alert's term", async () => {
    const navigate = jest.fn();
    await openNotificationTarget('school1', { screen: 'ReportCard', studentId: 's2', term: 'Term 1' }, navigate);
    expect(mockedGetMyChildren).toHaveBeenCalledWith('school1');
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('ReportCard', { student: { id: 's2', name: 'Ravi' }, defaultTerm: 'Term 1' });
  });

  it("passes on the alert's section, so the card from that class opens after a promotion", async () => {
    const navigate = jest.fn();
    await openNotificationTarget(
      'school1',
      { screen: 'ReportCard', studentId: 's2', term: 'Term 1', sectionId: 'sec-6a' },
      navigate
    );
    expect(navigate).toHaveBeenCalledWith('ReportCard', {
      student: { id: 's2', name: 'Ravi' },
      defaultTerm: 'Term 1',
      defaultSectionId: 'sec-6a',
    });
  });

  it('opens nothing for a child who is no longer linked', async () => {
    const navigate = jest.fn();
    await openNotificationTarget('school1', { screen: 'ReportCard', studentId: 'gone', term: 'Term 1' }, navigate);
    await openNotificationTarget('school1', { screen: 'ChildFees', studentId: 'gone' }, navigate);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('still opens fees and attendance with just the child', async () => {
    const navigate = jest.fn();
    await openNotificationTarget('school1', { screen: 'ChildFees', studentId: 's1' }, navigate);
    await openNotificationTarget('school1', { screen: 'AttendanceHistory', studentId: 's1' }, navigate);
    expect(navigate).toHaveBeenNthCalledWith(1, 'ChildFees', { student: { id: 's1', name: 'Asha' } });
    expect(navigate).toHaveBeenNthCalledWith(2, 'AttendanceHistory', { student: { id: 's1', name: 'Asha' } });
  });

  it('opens the payslip for a salary-paid alert, without looking up children', async () => {
    const navigate = jest.fn();
    await openNotificationTarget('school1', { screen: 'PayslipDetail', payrollLineId: 'line1' }, navigate);
    expect(navigate).toHaveBeenCalledWith('PayslipDetail', { payrollLineId: 'line1' });
    expect(mockedGetMyChildren).not.toHaveBeenCalled();
  });

  it('opens screens without a child straight away, without looking up children', async () => {
    const navigate = jest.fn();
    await openNotificationTarget('school1', { screen: 'Announcements' }, navigate);
    expect(navigate).toHaveBeenCalledWith('Announcements');
    expect(mockedGetMyChildren).not.toHaveBeenCalled();
  });

  it('opens the timetable on the change date, without looking up children', async () => {
    const navigate = jest.fn();
    await openNotificationTarget('school1', { screen: 'MyTimetable', date: '2026-10-14' }, navigate);
    await openNotificationTarget('school1', { screen: 'MyTimetable' }, navigate);
    expect(navigate).toHaveBeenNthCalledWith(1, 'MyTimetable', { date: '2026-10-14' });
    expect(navigate).toHaveBeenNthCalledWith(2, 'MyTimetable', undefined);
    expect(mockedGetMyChildren).not.toHaveBeenCalled();
  });

  it('opens the helpdesk chat without looking up children', async () => {
    const navigate = jest.fn();
    await openNotificationTarget('school1', { screen: 'HelpdeskBot' }, navigate);
    expect(navigate).toHaveBeenCalledWith('HelpdeskBot');
    expect(mockedGetMyChildren).not.toHaveBeenCalled();
  });

  it('opens the AI misuse log without looking up children, passing the pause along', async () => {
    const navigate = jest.fn();
    await openNotificationTarget('school1', { screen: 'AiMisuseLog', pauseId: 'p1' }, navigate);
    await openNotificationTarget('school1', { screen: 'AiMisuseLog' }, navigate);
    expect(navigate).toHaveBeenNthCalledWith(1, 'AiMisuseLog', { pauseId: 'p1' });
    expect(navigate).toHaveBeenNthCalledWith(2, 'AiMisuseLog', undefined);
    expect(mockedGetMyChildren).not.toHaveBeenCalled();
  });

  it("opens a student's own fees without looking up children", async () => {
    const navigate = jest.fn();
    await openNotificationTarget('school1', { screen: 'MyFees' }, navigate);
    expect(navigate).toHaveBeenCalledWith('MyFees');
    expect(mockedGetMyChildren).not.toHaveBeenCalled();
  });
});
