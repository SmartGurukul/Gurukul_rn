import { api, SLOW_TIMEOUT_MS } from './client';
import type {
  TutorAccess,
  TutorChapterMap,
  TutorChatReply,
  TutorChatThread,
  TutorChaptersResponse,
  TutorCompanionHome,
  TutorCompanionProfile,
  TutorCompanionSaveRequest,
  TutorDiagnosticAnswer,
  TutorDiagnosticResult,
  TutorQuizAnswersRequest,
  TutorQuizResult,
  TutorQuizWeekly,
  TutorReport,
  TutorSessionList,
  TutorSessionView,
  TutorSpeech,
  TutorToday,
  TutorTranscription,
  TutorTurnResult,
} from './types';

/** AI Tutor (workspace specs/ai-tutor-preview/contract.md). All routes are school-scoped. */

export function getMyTutorAccess(schoolId: string) {
  return api.get<TutorAccess>('/api/v1/tutor/me/access', schoolId);
}

export function getStudentTutorAccess(schoolId: string, studentId: string) {
  return api.get<TutorAccess>(`/api/v1/tutor/students/${studentId}/access`, schoolId);
}

export function getTutorChapters(schoolId: string) {
  return api.get<TutorChaptersResponse>('/api/v1/tutor/chapters', schoolId);
}

/**
 * Phase 2 knowledge map of one chapter with the student's mastery per point (workspace
 * specs/ai-tutor-adaptive/spec.md). A student sees their own; a parent or admin passes the studentId.
 */
export function getTutorChapterMap(schoolId: string, chapterId: string, studentId?: string) {
  const query = studentId ? `?studentId=${encodeURIComponent(studentId)}` : '';
  return api.get<TutorChapterMap>(`/api/v1/tutor/chapters/${encodeURIComponent(chapterId)}/map${query}`, schoolId);
}

export function startTutorSession(
  schoolId: string,
  chapterId: string,
  mode: 'TEXT' | 'VOICE',
  topicId?: string,
) {
  const body = topicId ? { chapterId, mode, topicId } : { chapterId, mode };
  return api.post<TutorSessionView>('/api/v1/tutor/sessions', body, schoolId);
}

export function sendTutorTurn(schoolId: string, sessionId: string, content: string) {
  return api.post<TutorTurnResult>(`/api/v1/tutor/sessions/${sessionId}/turns`, { content }, schoolId);
}

/**
 * The answers to the session's opening quick check. An empty list skips it: the plan then uses the
 * stored mastery. The result carries the first TEACH turn, so the chat continues from it.
 */
export function answerTutorDiagnostic(schoolId: string, sessionId: string, answers: TutorDiagnosticAnswer[]) {
  return api.post<TutorDiagnosticResult>(`/api/v1/tutor/sessions/${sessionId}/diagnostic`, { answers }, schoolId);
}

export function closeTutorSession(schoolId: string, sessionId: string) {
  return api.post<TutorSessionView>(`/api/v1/tutor/sessions/${sessionId}/close`, {}, schoolId);
}

export function getTutorSession(schoolId: string, sessionId: string) {
  return api.get<TutorSessionView>(`/api/v1/tutor/sessions/${sessionId}`, schoolId);
}

/** The signed-in student's sessions, or a child's / any student's for a parent or admin. */
export function listTutorSessions(schoolId: string, studentId?: string) {
  const query = studentId ? `?studentId=${encodeURIComponent(studentId)}` : '';
  return api.get<TutorSessionList>(`/api/v1/tutor/sessions${query}`, schoolId);
}

export function getTutorReport(schoolId: string, studentId: string) {
  return api.get<TutorReport>(`/api/v1/tutor/students/${studentId}/report`, schoolId);
}

export function getWeeklyTutorQuiz(schoolId: string) {
  return api.get<TutorQuizWeekly>('/api/v1/tutor/quiz/weekly', schoolId);
}

export function answerWeeklyTutorQuiz(schoolId: string, req: TutorQuizAnswersRequest) {
  return api.post<TutorQuizResult>('/api/v1/tutor/quiz/weekly/answers', req, schoolId);
}

/**
 * Voice input: the recorded clip goes to the server's speech-to-text. A 503 with errorCode
 * TUTOR_STT_UNAVAILABLE means no speech provider is configured; the screen falls back to typing.
 */
export function transcribeTutorAudio(schoolId: string, file: { uri: string; name: string; type: string }) {
  // iOS needs a file:// URI for a multipart part; a bare path makes fetch fail as "Network request failed".
  const uri = file.uri.startsWith('/') ? `file://${file.uri}` : file.uri;
  // A fresh FormData for every send: after a 401 the request is sent again, and a multipart body
  // that was already streamed once cannot be streamed a second time on every platform.
  const form = () => {
    const f = new FormData();
    f.append('audio', { ...file, uri } as unknown as Blob);
    return f;
  };
  // Speech-to-text on the server can take a while for a long clip.
  return api.post<TutorTranscription>('/api/v1/tutor/transcribe', form, schoolId, { timeoutMs: SLOW_TIMEOUT_MS });
}

/**
 * The chapters the student's class is on now, as marked by their teachers: subjects on today's
 * timetable first (in period order), then the rest.
 */
export function getMyTutorToday(schoolId: string) {
  return api.get<TutorToday>('/api/v1/tutor/me/today', schoolId);
}

/** Longest text POST /tutor/speak takes in one call. */
export const TUTOR_SPEAK_MAX_CHARS = 1500;

/**
 * The tutor's reply read aloud in a natural voice (an MP3, base64). 429 with errorCode
 * TUTOR_VOICE_LIMIT past the daily cap, 503 TUTOR_TTS_UNAVAILABLE when not configured; the caller
 * falls back to the device voice on any error.
 */
export function speakTutorText(schoolId: string, text: string, language?: 'hi' | 'en') {
  const body = language ? { text, language } : { text };
  return api.post<TutorSpeech>('/api/v1/tutor/speak', body, schoolId);
}

/** The companion home (workspace specs/ai-tutor-companion): character, streak, memory, check-in. */
export function getMyTutorCompanion(schoolId: string) {
  return api.get<TutorCompanionHome>('/api/v1/tutor/me/companion', schoolId);
}

/** Hatch or rename the companion. */
export function saveMyTutorCompanion(schoolId: string, req: TutorCompanionSaveRequest) {
  return api.put<TutorCompanionProfile>('/api/v1/tutor/me/companion', req, schoolId);
}

/** Forget the rolling profile the tutor keeps about the student. Mastery and sessions stay. */
export function clearMyTutorMemory(schoolId: string) {
  return api.delete<void>('/api/v1/tutor/me/companion/memory', schoolId);
}

/** Chat thread size per page; the server takes 1..50. */
export const TUTOR_CHAT_PAGE_SIZE = 30;

/**
 * The open conversation with the companion (workspace specs/ai-tutor-companion-chat), oldest first.
 * `before` (an ISO time) pages back from the oldest message already shown.
 */
export function getTutorChat(schoolId: string, params: { before?: string; limit?: number } = {}) {
  const query = new URLSearchParams();
  if (params.before) query.set('before', params.before);
  query.set('limit', String(params.limit ?? TUTOR_CHAT_PAGE_SIZE));
  return api.get<TutorChatThread>(`/api/v1/tutor/me/chat?${query.toString()}`, schoolId);
}

/** Say something to the companion. 403 without tutor access and 429 at the daily AI limit, as session turns. */
export function sendTutorChat(schoolId: string, content: string) {
  return api.post<TutorChatReply>('/api/v1/tutor/me/chat', { content }, schoolId);
}
