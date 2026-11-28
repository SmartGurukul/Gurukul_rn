import { Platform } from 'react-native';

import type { LoginResponse } from '../api/types';

/**
 * The web app's side of the bridge to the Android/iOS app that hosts it in a web view (the Open
 * School: src/screens/OpenSchoolWebScreen.tsx). Everything here is a no-op outside that web view,
 * so the same web build keeps working in a browser at smartgurukul.org/app.
 *
 * The native app owns the login. Refresh tokens are single-use, so two holders of one session
 * would log each other out; the web view gets the access token only and asks the host for a new
 * one when it runs out. The host also does what a web view cannot: reading replies aloud, the
 * hardware back button, logging out.
 */

/** What the host puts on `window` before the page's own scripts run. */
export interface HostBoot {
  /** The signed-in session, without its refresh token. */
  session: LoginResponse;
  schoolId: string;
}

/** Web view to host. Sent as JSON through `window.ReactNativeWebView.postMessage`. */
export type HostMessage =
  | { type: 'ready' }
  /** Asks for a session whose access token is not `token` (the one that ran out). */
  | { type: 'session'; id: number; token: string | null }
  | { type: 'logout' }
  | { type: 'speak'; text: string; language?: string; rate?: number }
  | { type: 'stopSpeech' }
  /** Back was pressed with nothing left to go back to. */
  | { type: 'exit' };

/** Host to web view, as the argument of `window.__gurukulHostReply(id, reply)`. */
export type HostSessionReply = { ok: true; session: LoginResponse } | { ok: false; reason: 'expired' | 'offline' };

/** The names the two sides share on `window`. */
export const HOST_BOOT_GLOBAL = '__GURUKUL_HOST__';
export const HOST_REPLY_GLOBAL = '__gurukulHostReply';
export const HOST_BACK_GLOBAL = '__gurukulHostBack';

const SESSION_REPLY_TIMEOUT_MS = 30 * 1000;

interface HostWindow {
  ReactNativeWebView?: { postMessage: (message: string) => void };
  [HOST_BOOT_GLOBAL]?: HostBoot;
  [HOST_REPLY_GLOBAL]?: (id: number, reply: HostSessionReply) => void;
  [HOST_BACK_GLOBAL]?: () => void;
}

function hostWindow(): HostWindow | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  return window as unknown as HostWindow;
}

/** True only for the web build running inside the app's web view. */
export function isEmbedded(): boolean {
  return !!hostWindow()?.ReactNativeWebView;
}

/** The session the host signed in with; null in a browser. */
export function getHostBoot(): HostBoot | null {
  const win = hostWindow();
  if (!win?.ReactNativeWebView) return null;
  const boot = win[HOST_BOOT_GLOBAL];
  return boot?.session?.token && boot.schoolId ? boot : null;
}

export function postToHost(message: HostMessage): void {
  try {
    hostWindow()?.ReactNativeWebView?.postMessage(JSON.stringify(message));
  } catch {
    // The host has gone away; nothing to tell.
  }
}

/** The host said the login is over. */
export class HostSessionExpiredError extends Error {}
/** The host could not reach the server, or did not answer. */
export class HostUnreachableError extends Error {}

let nextRequestId = 1;
const waiting = new Map<number, (reply: HostSessionReply) => void>();

/**
 * Asks the host for a session to carry on with. `staleToken` is the access token that ran out, so
 * a host that has already renewed it hands over the newer one instead of renewing twice.
 */
export function requestHostSession(staleToken: string | null): Promise<LoginResponse> {
  const win = hostWindow();
  if (!win?.ReactNativeWebView) return Promise.reject(new HostUnreachableError());
  win[HOST_REPLY_GLOBAL] ??= (id, reply) => {
    const settle = waiting.get(id);
    waiting.delete(id);
    settle?.(reply);
  };
  return new Promise<LoginResponse>((resolve, reject) => {
    const id = nextRequestId++;
    const timer = setTimeout(() => {
      waiting.delete(id);
      reject(new HostUnreachableError());
    }, SESSION_REPLY_TIMEOUT_MS);
    waiting.set(id, (reply) => {
      clearTimeout(timer);
      if (reply.ok) resolve(reply.session);
      else reject(reply.reason === 'expired' ? new HostSessionExpiredError() : new HostUnreachableError());
    });
    postToHost({ type: 'session', id, token: staleToken });
  });
}

/** Registers what the phone's back button does inside the web view; returns the undo. */
export function onHostBack(handler: () => void): () => void {
  const win = hostWindow();
  if (!win?.ReactNativeWebView) return () => {};
  win[HOST_BACK_GLOBAL] = handler;
  return () => {
    if (win[HOST_BACK_GLOBAL] === handler) delete win[HOST_BACK_GLOBAL];
  };
}
