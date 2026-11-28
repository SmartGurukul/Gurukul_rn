import { setStoredSession } from '../api/authStorage';
import { api, NetworkError, onSessionExpired, onSessionRefreshed, SessionExpiredError, setAuthSession } from '../api/client';
import type { LoginResponse } from '../api/types';
import { HostSessionExpiredError, HostUnreachableError, requestHostSession } from '../embed/host';

// The web app inside the app's web view (the Open School): the host app renews the login.
jest.mock('../api/authStorage', () => ({ setStoredSession: jest.fn(() => Promise.resolve()) }));
jest.mock('../embed/host', () => {
  class HostSessionExpiredError extends Error {}
  class HostUnreachableError extends Error {}
  return { HostSessionExpiredError, HostUnreachableError, isEmbedded: () => true, requestHostSession: jest.fn() };
});

const HOUR = 60 * 60 * 1000;

/** What the host hands over: an access token and its expiry, never a refresh token. */
function session(token: string, accessExpiresInMs = HOUR): LoginResponse {
  return {
    token,
    tokenType: 'Bearer',
    ownerType: 'STUDENT',
    ownerId: 'student-1',
    role: 'STUDENT',
    schoolId: 'school-1',
    username: 'learner',
    accessTokenExpiresAt: new Date(Date.now() + accessExpiresInMs).toISOString(),
  } as LoginResponse;
}

function jsonResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, headers: { get: () => null }, json: () => Promise.resolve(body) };
}

let calls: { url: string; auth?: string }[];
let rejectedToken: string | null;
const hostSession = requestHostSession as jest.Mock;

beforeEach(() => {
  calls = [];
  rejectedToken = null;
  hostSession.mockReset();
  (setStoredSession as jest.Mock).mockClear();
  globalThis.fetch = jest.fn(async (url: string, init: any) => {
    const auth = init.headers?.Authorization;
    calls.push({ url, auth });
    if (rejectedToken && auth === `Bearer ${rejectedToken}`) return jsonResponse(401, { success: false, message: 'Unauthorized' });
    return jsonResponse(200, { success: true, data: 'ok' });
  }) as unknown as typeof fetch;
  onSessionRefreshed(null);
  onSessionExpired(null);
  setAuthSession(null);
});

describe('session renewal inside the web view', () => {
  it('asks the host for a new token on a 401 and retries, without calling the refresh endpoint', async () => {
    setAuthSession(session('access-1'));
    rejectedToken = 'access-1';
    hostSession.mockResolvedValue(session('access-2'));
    const refreshed = jest.fn();
    onSessionRefreshed(refreshed);

    await expect(api.get('/api/v1/tutor/chapters', 'school-1')).resolves.toBe('ok');

    expect(hostSession).toHaveBeenCalledWith('access-1');
    expect(calls.map((c) => c.auth)).toEqual(['Bearer access-1', 'Bearer access-2']);
    expect(calls.some((c) => c.url.endsWith('/api/v1/auth/refresh'))).toBe(false);
    expect(refreshed).toHaveBeenCalledWith(expect.objectContaining({ token: 'access-2' }));
    // The login lives in the host app only.
    expect(setStoredSession).not.toHaveBeenCalled();
  });

  it('asks ahead of time when the access token is about to run out', async () => {
    setAuthSession(session('access-1', 30 * 1000));
    hostSession.mockResolvedValue(session('access-2'));

    await api.get('/api/v1/tutor/chapters', 'school-1');

    expect(hostSession).toHaveBeenCalledTimes(1);
    expect(calls.map((c) => c.auth)).toEqual(['Bearer access-2']);
  });

  it('shares one request to the host among requests that fail together', async () => {
    setAuthSession(session('access-1'));
    rejectedToken = 'access-1';
    hostSession.mockResolvedValue(session('access-2'));

    await Promise.all([api.get('/a', 'school-1'), api.get('/b', 'school-1'), api.get('/c', 'school-1')]);

    expect(hostSession).toHaveBeenCalledTimes(1);
  });

  it('ends the session when the host says the login is over', async () => {
    setAuthSession(session('access-1'));
    rejectedToken = 'access-1';
    hostSession.mockRejectedValue(new HostSessionExpiredError());
    const expired = jest.fn();
    onSessionExpired(expired);

    await expect(api.get('/api/v1/tutor/chapters', 'school-1')).rejects.toBeInstanceOf(SessionExpiredError);
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it('reports a host that cannot reach the server as a network failure, not a logout', async () => {
    setAuthSession(session('access-1'));
    rejectedToken = 'access-1';
    hostSession.mockRejectedValue(new HostUnreachableError());
    const expired = jest.fn();
    onSessionExpired(expired);

    await expect(api.get('/api/v1/tutor/chapters', 'school-1')).rejects.toBeInstanceOf(NetworkError);
    expect(expired).not.toHaveBeenCalled();
  });
});
