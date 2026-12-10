import type { Message, OwnerType } from '../api/types';
import { upsertMessage } from './chatMessages';

/** How long a sent message may stay unconfirmed before the bubble says it was not sent. */
export const SEND_TIMEOUT_MS = 15 * 1000;

/** An id the sender makes up for one send; the server echoes it on the stored message or the error. */
export function newClientMessageId(): string {
  return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** The id a pending bubble has in the list until the server's copy replaces it. */
export function localMessageId(clientMessageId: string): string {
  return `local-${clientMessageId}`;
}

/**
 * The bubble shown for a message the moment it is sent, before the server confirms it. It keeps
 * the text on screen: a send over a dead socket used to clear the composer and show nothing.
 */
export function pendingMessage(
  sender: { ownerType: OwnerType; ownerId: string },
  content: string,
  clientMessageId: string,
  nowIso: string = new Date().toISOString()
): Message {
  return {
    id: localMessageId(clientMessageId),
    senderKind: 'HUMAN',
    senderOwnerType: sender.ownerType,
    senderOwnerId: sender.ownerId,
    content,
    sentAt: nowIso,
    attachmentUrl: null,
    attachmentContentType: null,
    attachmentFileName: null,
    clientMessageId,
    localStatus: 'pending',
    localError: null,
  };
}

/** Shows the pending bubble (again, on a retry): status back to pending, any earlier error cleared. */
export function showSending(list: Message[], pending: Message): Message[] {
  return upsertMessage(list, { ...pending, localStatus: 'pending', localError: null });
}

/**
 * Drops the pending bubbles whose sends the server has now stored - the incoming copies carry
 * the same clientMessageId - so each message shows once, as the server's version.
 */
export function settlePending(list: Message[], incoming: Message[]): Message[] {
  const confirmed = new Set(incoming.map((m) => m.clientMessageId).filter((id): id is string => !!id));
  if (confirmed.size === 0) return list;
  const next = list.filter((m) => !(m.localStatus && m.clientMessageId && confirmed.has(m.clientMessageId)));
  return next.length === list.length ? list : next;
}

/** The pending bubble for `clientMessageId` becomes "not sent", with the server's reason if it gave one. */
export function markSendFailed(list: Message[], clientMessageId: string, error: string | null): Message[] {
  const index = list.findIndex((m) => m.localStatus === 'pending' && m.clientMessageId === clientMessageId);
  if (index < 0) return list;
  const failed: Message = { ...list[index], localStatus: 'failed', localError: error };
  return [...list.slice(0, index), failed, ...list.slice(index + 1)];
}
