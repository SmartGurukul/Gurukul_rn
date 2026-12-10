import type { Message } from '../api/types';
import { markSendFailed, pendingMessage, settlePending, showSending } from '../utils/chatPending';

const me = { ownerType: 'EMPLOYEE' as const, ownerId: 'teacher-1' };

function stored(id: string, sentAt: string, extra: Partial<Message> = {}): Message {
  return {
    id,
    senderKind: 'HUMAN',
    senderOwnerType: 'EMPLOYEE',
    senderOwnerId: 'teacher-1',
    content: `message ${id}`,
    sentAt,
    attachmentUrl: null,
    attachmentContentType: null,
    attachmentFileName: null,
    action: null,
    ...extra,
  };
}

describe('pending sends', () => {
  it('shows the text as a pending bubble of mine the moment it is sent', () => {
    const list = showSending([stored('a', '2026-12-10T10:00:00Z')], pendingMessage(me, 'Hello', 'c-1', '2026-12-10T10:00:05Z'));
    expect(list.map((m) => m.id)).toEqual(['a', 'local-c-1']);
    expect(list[1]).toMatchObject({ content: 'Hello', senderOwnerId: 'teacher-1', localStatus: 'pending', clientMessageId: 'c-1' });
  });

  it("drops the pending bubble once the server's copy of that send arrives", () => {
    const pending = pendingMessage(me, 'Hello', 'c-1', '2026-12-10T10:00:05Z');
    const list = showSending([], pending);
    const echo = stored('srv-1', '2026-12-10T10:00:06Z', { content: 'Hello', clientMessageId: 'c-1' });

    const settled = settlePending(list, [echo]);
    expect(settled).toEqual([]);
  });

  it('leaves the list alone when the incoming messages are not its pending sends', () => {
    const list = showSending([], pendingMessage(me, 'Hello', 'c-1'));
    expect(settlePending(list, [stored('x', '2026-12-10T10:00:00Z')])).toBe(list);
    expect(settlePending(list, [stored('y', '2026-12-10T10:00:00Z', { clientMessageId: 'c-other' })])).toBe(list);
  });

  it('turns a pending bubble into "not sent" with the reason, and a retry makes it pending again', () => {
    const pending = pendingMessage(me, 'Hello', 'c-1');
    const failed = markSendFailed(showSending([], pending), 'c-1', 'You are not part of this conversation');
    expect(failed[0]).toMatchObject({ localStatus: 'failed', localError: 'You are not part of this conversation', content: 'Hello' });

    const retried = showSending(failed, pending);
    expect(retried).toHaveLength(1);
    expect(retried[0]).toMatchObject({ localStatus: 'pending', localError: null });
  });

  it('ignores a failure for a send that is no longer pending', () => {
    const list = [stored('a', '2026-12-10T10:00:00Z')];
    expect(markSendFailed(list, 'c-1', null)).toBe(list);
  });
});
