import type { LoginResponse } from '../api/types';

// The page's side of the bridge to the app that hosts it in a web view (src/embed/host.ts).
jest.mock('react-native', () => ({ Platform: { OS: 'web' } }));

type Host = typeof import('../embed/host');

const session = { token: 'access-1', ownerType: 'STUDENT', ownerId: 'student-1' } as LoginResponse;

let posted: any[];
let win: Record<string, any>;

/** A fresh module per test, with or without the web view's `window.ReactNativeWebView`. */
function load(embedded: boolean): Host {
  posted = [];
  win = embedded ? { ReactNativeWebView: { postMessage: (m: string) => posted.push(JSON.parse(m)) } } : {};
  (globalThis as any).window = win;
  let host!: Host;
  jest.isolateModules(() => {
    host = require('../embed/host') as Host;
  });
  return host;
}

afterEach(() => {
  jest.useRealTimers();
  delete (globalThis as any).window;
});

describe('in a browser', () => {
  it('is not embedded and does nothing', async () => {
    const host = load(false);
    win[host.HOST_BOOT_GLOBAL] = { session, schoolId: 'school-1' };

    expect(host.isEmbedded()).toBe(false);
    expect(host.getHostBoot()).toBeNull();
    host.postToHost({ type: 'logout' });
    host.onHostBack(() => {})();
    expect(win[host.HOST_BACK_GLOBAL]).toBeUndefined();
    await expect(host.requestHostSession('access-1')).rejects.toBeInstanceOf(host.HostUnreachableError);
  });
});

describe('inside the web view', () => {
  it('reads the session the host handed over', () => {
    const host = load(true);
    expect(host.getHostBoot()).toBeNull();
    win[host.HOST_BOOT_GLOBAL] = { session, schoolId: 'school-1' };

    expect(host.isEmbedded()).toBe(true);
    expect(host.getHostBoot()).toEqual({ session, schoolId: 'school-1' });
  });

  it('resolves a session request with the host reply for that request', async () => {
    const host = load(true);
    const first = host.requestHostSession('access-1');
    const second = host.requestHostSession('access-1');
    expect(posted).toEqual([
      { type: 'session', id: posted[0].id, token: 'access-1' },
      { type: 'session', id: posted[1].id, token: 'access-1' },
    ]);
    expect(posted[0].id).not.toBe(posted[1].id);

    win[host.HOST_REPLY_GLOBAL](posted[1].id, { ok: true, session: { ...session, token: 'access-3' } });
    win[host.HOST_REPLY_GLOBAL](posted[0].id, { ok: true, session: { ...session, token: 'access-2' } });

    await expect(first).resolves.toMatchObject({ token: 'access-2' });
    await expect(second).resolves.toMatchObject({ token: 'access-3' });
  });

  it('tells an ended login apart from an unreachable server', async () => {
    const host = load(true);
    const expired = host.requestHostSession('access-1');
    const offline = host.requestHostSession('access-1');
    win[host.HOST_REPLY_GLOBAL](posted[0].id, { ok: false, reason: 'expired' });
    win[host.HOST_REPLY_GLOBAL](posted[1].id, { ok: false, reason: 'offline' });

    await expect(expired).rejects.toBeInstanceOf(host.HostSessionExpiredError);
    await expect(offline).rejects.toBeInstanceOf(host.HostUnreachableError);
  });

  it('gives up on a host that never answers', async () => {
    jest.useFakeTimers();
    const host = load(true);
    const pending = host.requestHostSession('access-1');
    const outcome = expect(pending).rejects.toBeInstanceOf(host.HostUnreachableError);
    jest.advanceTimersByTime(31 * 1000);
    await outcome;
  });

  it('registers and removes the back handler', () => {
    const host = load(true);
    const back = jest.fn();
    const remove = host.onHostBack(back);
    win[host.HOST_BACK_GLOBAL]();
    expect(back).toHaveBeenCalledTimes(1);
    remove();
    expect(win[host.HOST_BACK_GLOBAL]).toBeUndefined();
  });
});
