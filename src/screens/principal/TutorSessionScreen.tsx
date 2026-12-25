import { FontAwesome5 } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { getErrorMessage } from '../../api/errorMessage';
import { answerTutorDiagnostic, closeTutorSession, getMyTutorCompanion, getTutorSession, listTutorSessions, sendTutorTurn } from '../../api/tutor';
import { getStudent } from '../../api/students';
import type { TutorCitation, TutorCompanionProfile, TutorDiagnosticItem, TutorDiagnosticItemResult, TutorSessionView, TutorStage, TutorTurnView } from '../../api/types';
import { ErrorNotice } from '../../components/ErrorNotice';
import { ScreenHeader, headerButtonStyle } from '../../components/ScreenHeader';
import type { CompanionState } from '../../components/TutorCompanion';
import { ConceptDiagram } from '../../components/tutor/ConceptDiagram';
import { TutorAvatar } from '../../components/tutor/TutorAvatar';
import { normalizeVisual } from '../../utils/tutorVisual';
import { useSchoolId } from '../../context/SchoolContext';
import { useComposerBottomPadding } from '../../hooks/useComposerBottomPadding';
import { useKeyboardInset } from '../../hooks/useKeyboardInset';
import { useTutorVoiceInput } from '../../hooks/useTutorVoiceInput';
import { colors, radius, spacing, tints } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import type { PrincipalStackParamList } from '../../types/principal';
import {
  diagnosticComplete,
  HINT_ANSWER_LEVEL,
  hintTagKey,
  JUST_TELL_ME_MESSAGE,
  latestTutorTurn,
  speechLanguageFor,
  stageLabelKey,
  stuckOnPoint,
  TUTOR_STAGES,
  visibleTurns,
} from '../../utils/tutor';
import { HANDS_FREE_SUPPORTED, readHandsFree, writeHandsFree } from '../../utils/handsFree';
import { speakTutor, stopTutorSpeech } from '../../utils/tutorSpeech';

type Props = NativeStackScreenProps<PrincipalStackParamList, 'TutorSession'>;

const SPEECH_OPTIONS = { rate: 0.95 };

/**
 * A live tutoring session: the turns so far, the stage strip, the tutor's citations, and a
 * composer that takes typing or a short voice clip. The server owns the plan and the stage; the
 * screen only shows what each turn result says. When the tutor closes the session (or the student
 * ends it), the end state replaces the composer.
 */
export function TutorSessionScreen({ route, navigation }: Props) {
  const { t } = useTranslation();
  const schoolId = useSchoolId();
  const { sessionId } = route.params;
  const androidKeyboardInset = useKeyboardInset(Platform.OS === 'android');
  const composerBottomPadding = useComposerBottomPadding();
  const listRef = useRef<FlatList<TutorTurnView>>(null);

  const [session, setSession] = useState<TutorSessionView | null>(route.params.session ?? null);
  const [loading, setLoading] = useState(!route.params.session);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [turns, setTurns] = useState<TutorTurnView[]>(route.params.session?.turns ?? []);
  const [stage, setStage] = useState<TutorStage | null>(route.params.session?.stage ?? null);
  // The lesson rhythm (specs/tutor-class-lessons-voice): which plan step is being taught, from the
  // session and then each turn. Absent from an older server, and then no board shows.
  const [stepIndex, setStepIndex] = useState<number | null>(route.params.session?.stepIndex ?? null);
  const [stepCount, setStepCount] = useState<number | null>(route.params.session?.stepCount ?? null);
  const [ended, setEnded] = useState(route.params.session ? route.params.session.status !== 'ACTIVE' : false);
  // The guard's text for the latest reply, shown above that bubble until the next reply.
  const [notice, setNotice] = useState<{ turnId: string; text: string } | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [speakOn, setSpeakOn] = useState(route.params.session?.mode === 'VOICE');
  const [speaking, setSpeaking] = useState(false);
  const [citation, setCitation] = useState<TutorCitation | null>(null);
  // Voice sessions open on the companion (character + voice-first); text sessions on the chat. Both
  // keep a header toggle to switch. The companion IS the voice-first surface.
  const [viewMode, setViewMode] = useState<'companion' | 'chat'>(route.params.session?.mode === 'VOICE' ? 'companion' : 'chat');
  // A warm one-line greeting composed from the student's name, their last session and this focus topic.
  const [greeting, setGreeting] = useState<string | null>(null);
  const greetedRef = useRef(false);

  // Phase 2 quick check: a new session can open with 3 to 5 diagnostic items. They are answered (or
  // skipped) before the chat; the server's reply carries the first TEACH turn and the per-item
  // results, which stay above the chat. A resumed session never carries a diagnostic.
  const [diagnostic, setDiagnostic] = useState<TutorDiagnosticItem[] | null>(() => {
    const items = route.params.session?.diagnostic?.items;
    return items && items.length > 0 ? items : null;
  });
  const [diagnosticAnswers, setDiagnosticAnswers] = useState<Record<string, string | undefined>>({});
  const [diagnosticResults, setDiagnosticResults] = useState<TutorDiagnosticItemResult[] | null>(null);
  const [submittingDiagnostic, setSubmittingDiagnostic] = useState(false);
  const [diagnosticError, setDiagnosticError] = useState<string | null>(null);

  // The student's companion (specs/ai-tutor-companion): the name signs the captions, the look colours the character.
  const [companion, setCompanion] = useState<TutorCompanionProfile | null>(null);
  useEffect(() => {
    let cancelled = false;
    getMyTutorCompanion(schoolId)
      .then((home) => {
        if (!cancelled) setCompanion(home.companion);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [schoolId]);
  // Hands-free: once the tutor finishes speaking, listening starts on its own and stops after a pause.
  // On for voice sessions; the student can switch it off, and the web build has no metering.
  // Default on for voice; a saved choice (shared with the companion chat) overrides it.
  const [handsFree, setHandsFree] = useState(HANDS_FREE_SUPPORTED);
  useEffect(() => {
    let active = true;
    readHandsFree(schoolId).then((pref) => {
      if (active && pref !== null) setHandsFree(pref);
    });
    return () => {
      active = false;
    };
  }, [schoolId]);
  // Set while a reply is being read aloud, so hands-free knows a turn just ended when it stops.
  const wasSpeaking = useRef(false);

  // The server's natural voice (naturalVoiceAvailable, from the voice-input hook's access call);
  // read through a ref by the speech effects, which run before the hook below.
  const naturalVoiceRef = useRef(false);

  // Which tutor reply was last read aloud, so resuming a session does not re-read old turns.
  const lastSpoken = useRef<string | null>(null);

  useEffect(() => {
    if (route.params.session) return;
    let cancelled = false;
    getTutorSession(schoolId, sessionId)
      .then((view) => {
        if (cancelled) return;
        setSession(view);
        setTurns(view.turns);
        setStage(view.stage);
        setStepIndex(view.stepIndex ?? null);
        setStepCount(view.stepCount ?? null);
        setEnded(view.status !== 'ACTIVE');
        setSpeakOn(view.mode === 'VOICE');
        setViewMode(view.mode === 'VOICE' ? 'companion' : 'chat');
        lastSpoken.current = latestTutorTurn(view.turns)?.id ?? null;
      })
      .catch((e) => {
        if (!cancelled) setLoadError(getErrorMessage(e));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [schoolId, sessionId, route.params.session]);

  // Read each new tutor reply aloud while the speaker is on; stop whatever is still playing first.
  const latest = latestTutorTurn(turns);
  useEffect(() => {
    if (!latest || latest.id === lastSpoken.current) return;
    lastSpoken.current = latest.id;
    if (!speakOn) return;
    speakTutor(latest.content, {
      ...SPEECH_OPTIONS,
      language: speechLanguageFor(latest.content),
      schoolId,
      natural: naturalVoiceRef.current,
      onDone: () => setSpeaking(false),
      onStopped: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
    // After speakTutor: it stops the line before, whose onStopped clears the flag.
    setSpeaking(true);
  }, [latest, speakOn, schoolId]);

  // Compose and (for a fresh voice session) speak the warm greeting once the session is known.
  useEffect(() => {
    if (greetedRef.current || !session) return;
    greetedRef.current = true;
    const focusTopic = session.plan?.focusTopicTitle ?? session.chapterTitle;
    const sessionId_ = session.id;
    const mode = session.mode;
    const hasTutorTurn = !!latestTutorTurn(session.turns);
    let cancelled = false;
    (async () => {
      let name: string | null = null;
      let lastTopic: string | null = null;
      try {
        const student = await getStudent(schoolId, session.studentId);
        name = student.name ? student.name.trim().split(/\s+/)[0] : null;
      } catch {
        /* greet without a name */
      }
      try {
        const list = await listTutorSessions(schoolId);
        const prior = list.sessions.find((s) => s.id !== sessionId_ && s.status !== 'ACTIVE' && s.chapterTitle);
        lastTopic = prior?.chapterTitle ?? null;
      } catch {
        /* greet without history */
      }
      if (cancelled) return;
      const who = name ?? t('tutor.companion.friend');
      const text = lastTopic
        ? t('tutor.companion.greetingReturning', { name: who, lastTopic, focusTopic })
        : t('tutor.companion.greetingNew', { name: who, focusTopic });
      setGreeting(text);
      // Speak the greeting only for a fresh voice session with the speaker on, before any reply exists.
      if (mode === 'VOICE' && speakOn && !hasTutorTurn && !latestTutorTurn(turns)) {
        speakTutor(text, {
          ...SPEECH_OPTIONS,
          language: speechLanguageFor(text),
          schoolId,
          natural: naturalVoiceRef.current,
          onDone: () => setSpeaking(false),
          onStopped: () => setSpeaking(false),
          onError: () => setSpeaking(false),
        });
        // After speakTutor: it stops the line before, whose onStopped clears the flag.
        setSpeaking(true);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, schoolId]);

  useEffect(
    () => () => {
      stopTutorSpeech();
    },
    [],
  );

  // Leaving the screen (another screen pushed on top) silences the tutor too.
  useEffect(() => navigation.addListener('blur', () => stopTutorSpeech()), [navigation]);

  const toggleSpeaker = () => {
    if (speakOn) {
      stopTutorSpeech();
      setSpeaking(false);
    }
    setSpeakOn((on) => !on);
  };

  const send = useCallback(
    async (text: string) => {
      const content = text.trim();
      if (!content || sending || ended) return;
      const localTurn: TutorTurnView = {
        id: `local-${Date.now()}`,
        seq: turns.length + 1,
        role: 'STUDENT',
        stage,
        content,
        citations: [],
        topicId: null,
        createdAt: new Date().toISOString(),
        latencyMs: null,
      };
      setTurns((prev) => [...prev, localTurn]);
      setInput('');
      setSending(true);
      setSendError(null);
      try {
        const result = await sendTutorTurn(schoolId, sessionId, content);
        setTurns((prev) => [...prev, result.turn]);
        setStage(result.stage);
        if (typeof result.stepIndex === 'number') setStepIndex(result.stepIndex);
        if (typeof result.stepCount === 'number') setStepCount(result.stepCount);
        setNotice(result.notice ? { turnId: result.turn.id, text: result.notice } : null);
        if (result.sessionEnded || result.status !== 'ACTIVE') {
          setEnded(true);
          // The closed view carries the summary and XP; the reply itself is already on screen.
          getTutorSession(schoolId, sessionId)
            .then(setSession)
            .catch(() => {});
        }
      } catch (e) {
        setSendError(getErrorMessage(e));
        setTurns((prev) => prev.filter((turn) => turn.id !== localTurn.id));
        setInput(content);
      } finally {
        setSending(false);
      }
    },
    [ended, schoolId, sending, sessionId, stage, turns.length],
  );

  const submitDiagnostic = async (skip: boolean) => {
    if (!diagnostic || submittingDiagnostic) return;
    const answers = skip
      ? []
      : diagnostic.flatMap((item) => {
          const key = diagnosticAnswers[item.id];
          return key ? [{ itemId: item.id, key }] : [];
        });
    setSubmittingDiagnostic(true);
    setDiagnosticError(null);
    try {
      const result = await answerTutorDiagnostic(schoolId, sessionId, answers);
      setDiagnosticResults(skip ? [] : result.results);
      setTurns((prev) => (prev.some((turn) => turn.id === result.turn.id) ? prev : [...prev, result.turn]));
      setStage(result.stage);
      setDiagnostic(null);
    } catch (e) {
      setDiagnosticError(getErrorMessage(e));
    } finally {
      setSubmittingDiagnostic(false);
    }
  };

  // Voice input (shared with the companion chat). A voice session sends what was said straight
  // away; a text session puts it in the box to edit first.
  const { recording, seconds, transcribing, micHidden, micNotice, naturalVoice, startRecording, stopRecording } = useTutorVoiceInput({
    schoolId,
    autoStop: handsFree,
    busy: sending,
    onTranscript: async (spoken) => {
      if (session?.mode === 'VOICE') await send(spoken);
      else setInput((current) => (current.trim() ? `${current.trim()} ${spoken}` : spoken));
    },
  });

  useEffect(() => {
    naturalVoiceRef.current = naturalVoice;
  }, [naturalVoice]);

  // Hands-free start: the moment the tutor's voice stops, listen for the student's answer. The gate
  // is read through a ref kept current every render, so the effect can depend only on `speaking`
  // without ever acting on a stale snapshot of the other conditions.
  const restartListening = useRef<() => void>(() => {});
  useEffect(() => {
    restartListening.current = () => {
      if (handsFree && viewMode === 'companion' && !micHidden && !ended && !recording && !transcribing && !sending && session?.mode === 'VOICE' && !diagnostic) {
        void startRecording();
      }
    };
  });
  useEffect(() => {
    if (speaking) {
      wasSpeaking.current = true;
      return;
    }
    if (!wasSpeaking.current) return;
    wasSpeaking.current = false;
    restartListening.current();
  }, [speaking]);

  const confirmEnd = () => {
    Alert.alert(t('tutor.session.endTitle'), t('tutor.session.endMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('tutor.session.endConfirm'),
        style: 'destructive',
        onPress: async () => {
          setClosing(true);
          try {
            const view = await closeTutorSession(schoolId, sessionId);
            stopTutorSpeech();
            setSession(view);
            setTurns(view.turns.length ? view.turns : turns);
            setStage(view.stage);
            setEnded(true);
          } catch (e) {
            setSendError(getErrorMessage(e));
          } finally {
            setClosing(false);
          }
        },
      },
    ]);
  };

  const shown = visibleTurns(turns);
  const canSend = !!input.trim() && !sending && !ended && !recording && !transcribing;
  const offerAnswer = !ended && !sending && stuckOnPoint(turns);

  // The character's state follows the session lifecycle.
  const companionState: CompanionState = recording
    ? 'listening'
    : sending || transcribing || submittingDiagnostic
      ? 'thinking'
      : ended
        ? 'celebrate'
        : speaking
          ? 'speaking'
          : 'idle';
  // What the character "says": the tutor's latest line, else the warm greeting.
  const caption = latest?.content ?? greeting ?? '';
  const toggleView = () => setViewMode((m) => (m === 'companion' ? 'chat' : 'companion'));

  // The board: while teaching, the step in hand and its one line (plan.board), like a teacher's
  // blackboard. An older session without board lines shows the step itself.
  const boardStep = !ended && stage === 'TEACH' && stepCount && stepCount > 0 && stepIndex !== null && stepIndex >= 0 && stepIndex < stepCount ? stepIndex : null;
  const boardLine = boardStep !== null ? (session?.plan?.board?.[boardStep] ?? session?.plan?.steps?.[boardStep] ?? null) : null;
  const boardCard =
    boardStep !== null ? (
      <View style={styles.board} testID="tutor-board" accessibilityRole="summary">
        <Text style={styles.boardStep}>{t('tutor.session.boardStep', { current: boardStep + 1, total: stepCount })}</Text>
        {boardLine ? (
          <Text style={styles.boardLine} numberOfLines={3}>
            {boardLine}
          </Text>
        ) : null}
      </View>
    ) : null;

  const renderTurn = ({ item }: { item: TutorTurnView }) => {
    const mine = item.role === 'STUDENT';
    const hintKey = mine ? null : hintTagKey(item.hintLevel);
    const visual = mine ? null : normalizeVisual(item.visual);
    return (
      <View style={[styles.turn, mine ? styles.turnMine : styles.turnTutor]}>
        {notice && notice.turnId === item.id && (
          <View style={styles.noticeBanner} accessibilityRole="alert">
            <FontAwesome5 name="info-circle" size={13} color={tints.marigold.fg} />
            <Text style={styles.noticeText}>{notice.text}</Text>
          </View>
        )}
        {hintKey && (
          <View style={[styles.hintTag, hintKey === 'tutor.hint.answer' && styles.hintTagAnswer]} testID={`tutor-hint-${item.id}`}>
            <FontAwesome5 name={hintKey === 'tutor.hint.answer' ? 'check' : 'lightbulb'} size={9} color={hintKey === 'tutor.hint.answer' ? tints.mint.fg : tints.marigold.fg} />
            <Text style={[styles.hintTagText, hintKey === 'tutor.hint.answer' && styles.hintTagTextAnswer]}>
              {hintKey === 'tutor.hint.answer'
                ? t('tutor.hint.answer')
                : t('tutor.hint.level', { level: item.hintLevel, total: HINT_ANSWER_LEVEL })}
            </Text>
          </View>
        )}
        {!mine && visual && <ConceptDiagram visual={visual} playing={speaking && latest?.id === item.id} />}
        <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTutor]}>
          <Text selectable style={[styles.bubbleText, mine && styles.bubbleTextMine]}>
            {item.content}
          </Text>
        </View>
        {!mine && item.citations.length > 0 && (
          <View style={styles.citations}>
            {item.citations.map((c) => (
              <Pressable key={c.chunkId} style={styles.citationChip} onPress={() => setCitation(c)} accessibilityRole="button">
                <FontAwesome5 name="book-open" size={10} color={tints.sky.fg} />
                <Text style={styles.citationText} numberOfLines={1}>
                  {c.citation}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    );
  };

  const title = companion ? companion.name : session ? `${session.chapterNumber}. ${session.chapterTitle}` : t('tutor.title');
  const subtitle = companion && session ? `${session.chapterNumber}. ${session.chapterTitle}` : session?.bookTitle;

  const answered = diagnostic ? diagnostic.filter((item) => !!diagnosticAnswers[item.id]).length : 0;
  const canSubmitDiagnostic = !!diagnostic && diagnosticComplete(diagnostic.map((item) => item.id), diagnosticAnswers) && !submittingDiagnostic;

  const renderDiagnostic = (items: TutorDiagnosticItem[]) => (
    <ScrollView style={styles.flex} contentContainerStyle={styles.diagnosticContent} keyboardShouldPersistTaps="handled" testID="tutor-diagnostic">
      <View style={styles.diagnosticHead}>
        <View style={styles.flex}>
          <Text style={styles.diagnosticTitle}>{t('tutor.diagnostic.title')}</Text>
          <Text style={styles.diagnosticIntro}>{t('tutor.diagnostic.intro')}</Text>
        </View>
        <Text style={styles.diagnosticProgress}>{t('tutor.diagnostic.progress', { current: answered, total: items.length })}</Text>
      </View>
      {items.map((item, index) => (
        <View key={item.id} style={styles.diagnosticCard} testID={`tutor-diagnostic-item-${item.id}`}>
          <Text style={styles.diagnosticNumber}>{t('tutor.diagnostic.question', { number: index + 1 })}</Text>
          <Text style={styles.diagnosticStem}>{item.stem}</Text>
          {item.options.map((option) => {
            const picked = diagnosticAnswers[item.id] === option.key;
            return (
              <Pressable
                key={option.key}
                style={[styles.optionCard, picked && styles.optionCardPicked]}
                onPress={() => setDiagnosticAnswers((prev) => ({ ...prev, [item.id]: option.key }))}
                disabled={submittingDiagnostic}
                accessibilityRole="radio"
                accessibilityState={{ checked: picked }}
                testID={`tutor-diagnostic-option-${item.id}-${option.key}`}
              >
                <View style={[styles.optionKey, picked && styles.optionKeyPicked]}>
                  <Text style={[styles.optionKeyText, picked && styles.optionKeyTextPicked]}>{option.key}</Text>
                </View>
                <Text style={[styles.optionText, picked && styles.optionTextPicked]}>{option.text}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}
      {diagnosticError && <ErrorNotice message={diagnosticError} />}
      <Pressable
        style={[styles.primaryButton, !canSubmitDiagnostic && styles.disabled]}
        onPress={() => void submitDiagnostic(false)}
        disabled={!canSubmitDiagnostic}
        accessibilityRole="button"
        testID="tutor-diagnostic-submit"
      >
        {submittingDiagnostic ? (
          <ActivityIndicator color={colors.white} />
        ) : (
          <Text style={styles.primaryButtonText}>{t('tutor.diagnostic.submit')}</Text>
        )}
      </Pressable>
      <Pressable
        style={styles.secondaryButton}
        onPress={() => void submitDiagnostic(true)}
        disabled={submittingDiagnostic}
        accessibilityRole="button"
        testID="tutor-diagnostic-skip"
      >
        <Text style={styles.secondaryButtonText}>{t('tutor.diagnostic.skip')}</Text>
      </Pressable>
    </ScrollView>
  );

  // The quick check's per-item results, shown above the chat for the rest of the session.
  const diagnosticSummary =
    diagnosticResults && diagnosticResults.length > 0 ? (
      <View style={styles.resultsCard} testID="tutor-diagnostic-results">
        <Text style={styles.resultsTitle}>
          {t('tutor.diagnostic.score', { correct: diagnosticResults.filter((r) => r.correct).length, total: diagnosticResults.length })}
        </Text>
        {diagnosticResults.map((result, index) => (
          <View key={result.itemId} style={styles.resultRow}>
            <FontAwesome5 name={result.correct ? 'check-circle' : 'times-circle'} size={14} color={result.correct ? colors.success : colors.error} />
            <Text style={styles.resultText}>
              {t('tutor.diagnostic.question', { number: index + 1 })}
              {': '}
              {result.correct ? t('tutor.diagnostic.correct') : result.remediation || result.misconception || t('tutor.diagnostic.wrong')}
            </Text>
          </View>
        ))}
      </View>
    ) : null;

  const endCardView =
    ended && session ? (
      <View style={styles.endCard}>
        <Text style={styles.endTitle}>{t('tutor.session.endedTitle')}</Text>
        {session.summary ? <Text style={styles.endSummary}>{session.summary}</Text> : null}
        {!!session.xpAwarded && (
          <View style={styles.xpBadge}>
            <FontAwesome5 name="star" size={12} color={colors.warning} />
            <Text style={styles.xpText}>{t('tutor.session.xp', { xp: session.xpAwarded })}</Text>
          </View>
        )}
        <Pressable style={styles.primaryButton} onPress={() => navigation.navigate('TutorSubjects')} accessibilityRole="button">
          <Text style={styles.primaryButtonText}>{t('tutor.session.backToChapters')}</Text>
        </Pressable>
        <Pressable style={styles.secondaryButton} onPress={() => navigation.navigate('TutorSessions')} accessibilityRole="button">
          <Text style={styles.secondaryButtonText}>{t('tutor.session.seeSessions')}</Text>
        </Pressable>
      </View>
    ) : null;

  const renderCompanion = () => (
    <ScrollView style={styles.flex} contentContainerStyle={styles.companionContent} keyboardShouldPersistTaps="handled" testID="tutor-companion">
      {diagnosticSummary}
      <View style={styles.companionStage}>
        <TutorAvatar state={companionState} size={172} look={companion?.look ?? 'VIOLET'} character={companion?.character} />
      </View>
      {caption ? <Text style={styles.caption}>{caption}</Text> : null}
      {sending ? <Text style={styles.companionHint}>{t('tutor.session.thinking')}</Text> : null}
      {micNotice ? (
        <View style={styles.micNotice}>
          <Text style={styles.micNoticeText}>{micNotice}</Text>
        </View>
      ) : null}
      {sendError ? <ErrorNotice message={sendError} /> : null}
      {offerAnswer ? (
        <Pressable style={[styles.justTellMe, styles.justTellMeCenter]} onPress={() => send(JUST_TELL_ME_MESSAGE)} accessibilityRole="button" testID="tutor-just-tell-me">
          <FontAwesome5 name="hand-point-right" size={12} color={colors.primary} />
          <Text style={styles.justTellMeText}>{t('tutor.hint.justTellMe')}</Text>
        </Pressable>
      ) : null}

      {ended ? (
        endCardView
      ) : (
        <View style={styles.companionControls}>
          {micHidden ? (
            <>
              <Text style={styles.companionHint}>{t('tutor.companion.voiceOffUseText')}</Text>
              <Pressable style={styles.primaryButton} onPress={toggleView} accessibilityRole="button">
                <Text style={styles.primaryButtonText}>{t('tutor.companion.switchToText')}</Text>
              </Pressable>
            </>
          ) : recording ? (
            <>
              <Pressable style={styles.bigMicRecording} onPress={() => void stopRecording()} accessibilityRole="button" accessibilityLabel={t('tutor.session.stop')}>
                <FontAwesome5 name="stop" size={24} color={colors.white} />
              </Pressable>
              <Text style={styles.companionTapHint}>{t('tutor.session.recording', { seconds })}</Text>
            </>
          ) : (
            <>
              <Pressable
                style={[styles.bigMic, (transcribing || sending) && styles.disabled]}
                onPress={startRecording}
                disabled={transcribing || sending}
                accessibilityRole="button"
                accessibilityLabel={t('tutor.session.speak')}
              >
                {transcribing ? <ActivityIndicator color={colors.white} /> : <FontAwesome5 name="microphone" size={28} color={colors.white} />}
              </Pressable>
              <Text style={styles.companionTapHint}>{handsFree ? t('tutor.home.handsFreeOn', { name: companion?.name ?? t('tutor.home.unnamed') }) : t('tutor.companion.tapToSpeak')}</Text>
            </>
          )}
          {!recording && !micHidden && Platform.OS !== 'web' && (
            <Pressable
              onPress={() => setHandsFree((on) => { const next = !on; writeHandsFree(schoolId, next); return next; })}
              accessibilityRole="switch"
              accessibilityState={{ checked: handsFree }}
              style={[styles.handsFree, handsFree && styles.handsFreeOn]}
              testID="tutor-hands-free"
            >
              <FontAwesome5 name={handsFree ? 'assistive-listening-systems' : 'hand-pointer'} size={12} color={handsFree ? colors.white : colors.primary} />
              <Text style={[styles.handsFreeText, handsFree && styles.handsFreeTextOn]}>{t('tutor.home.handsFree')}</Text>
            </Pressable>
          )}
          {!recording && (
            <Pressable onPress={toggleView} accessibilityRole="button" style={styles.switchLink}>
              <FontAwesome5 name="keyboard" size={12} color={colors.primary} />
              <Text style={styles.switchLinkText}>{t('tutor.companion.switchToText')}</Text>
            </Pressable>
          )}
        </View>
      )}
    </ScrollView>
  );

  return (
    <View style={styles.root}>
      <ScreenHeader
        title={title}
        subtitle={subtitle}
        onBack={() => navigation.goBack()}
        rightAction={
          <View style={styles.headerActions}>
            <Pressable
              style={headerButtonStyle}
              onPress={toggleView}
              accessibilityRole="button"
              accessibilityLabel={t(viewMode === 'companion' ? 'tutor.companion.switchToText' : 'tutor.companion.switchToCompanion')}
              testID="tutor-view-toggle"
            >
              <FontAwesome5 name={viewMode === 'companion' ? 'comment-alt' : 'robot'} size={15} color={colors.textPrimary} />
            </Pressable>
            <Pressable
              style={[headerButtonStyle, speakOn && styles.headerButtonOn]}
              onPress={toggleSpeaker}
              accessibilityRole="button"
              accessibilityLabel={t(speakOn ? 'tutor.session.speakerOff' : 'tutor.session.speakerOn')}
            >
              <FontAwesome5 name={speakOn ? 'volume-up' : 'volume-mute'} size={16} color={speakOn ? colors.white : colors.textPrimary} />
            </Pressable>
            {!ended && (
              <Pressable
                style={headerButtonStyle}
                onPress={confirmEnd}
                disabled={closing}
                accessibilityRole="button"
                accessibilityLabel={t('tutor.session.end')}
              >
                {closing ? <ActivityIndicator size="small" color={colors.error} /> : <FontAwesome5 name="stop" size={14} color={colors.error} />}
              </Pressable>
            )}
          </View>
        }
      >
        <View style={styles.stageStrip}>
          {TUTOR_STAGES.map((s) => {
            const active = s === stage;
            return (
              <View key={s} style={[styles.stagePill, active && styles.stagePillActive]}>
                <Text style={[styles.stageText, active && styles.stageTextActive]}>{t(stageLabelKey(s))}</Text>
              </View>
            );
          })}
        </View>
      </ScreenHeader>

      {!loading && !loadError && !(diagnostic && !ended) ? boardCard : null}
      {loading ? (
        <ActivityIndicator color={colors.primary} style={styles.loading} />
      ) : loadError ? (
        <ErrorNotice message={loadError} inset />
      ) : diagnostic && !ended ? (
        renderDiagnostic(diagnostic)
      ) : viewMode === 'companion' ? (
        renderCompanion()
      ) : (
        <KeyboardAvoidingView
          style={[styles.flex, { paddingBottom: androidKeyboardInset }]}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <FlatList
            ref={listRef}
            data={shown}
            keyExtractor={(item) => item.id}
            renderItem={renderTurn}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
            ListHeaderComponent={diagnosticSummary ?? undefined}
            ListFooterComponent={endCardView ?? undefined}
          />

          {sending && (
            <View style={styles.thinkingRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.thinkingText}>{t('tutor.session.thinking')}</Text>
            </View>
          )}
          {sendError && <ErrorNotice message={sendError} inset />}
          {micNotice && (
            <View style={styles.micNotice}>
              <Text style={styles.micNoticeText}>{micNotice}</Text>
            </View>
          )}

          {offerAnswer && (
            <View style={styles.justTellMeRow}>
              <Pressable style={styles.justTellMe} onPress={() => send(JUST_TELL_ME_MESSAGE)} accessibilityRole="button" testID="tutor-just-tell-me">
                <FontAwesome5 name="hand-point-right" size={12} color={colors.primary} />
                <Text style={styles.justTellMeText}>{t('tutor.hint.justTellMe')}</Text>
              </Pressable>
            </View>
          )}

          {!ended && (
            <View style={[styles.inputRow, { paddingBottom: composerBottomPadding }]}>
              {recording ? (
                <View style={styles.recordingRow}>
                  <View style={styles.recordingDot} />
                  <Text style={styles.recordingText}>{t('tutor.session.recording', { seconds })}</Text>
                  <Pressable style={styles.stopButton} onPress={() => void stopRecording()} accessibilityRole="button">
                    <FontAwesome5 name="stop" size={12} color={colors.white} />
                    <Text style={styles.stopText}>{t('tutor.session.stop')}</Text>
                  </Pressable>
                </View>
              ) : (
                <>
                  {!micHidden && (
                    <Pressable
                      style={[styles.micButton, (transcribing || sending) && styles.disabled]}
                      onPress={startRecording}
                      disabled={transcribing || sending}
                      accessibilityRole="button"
                      accessibilityLabel={t('tutor.session.speak')}
                    >
                      {transcribing ? <ActivityIndicator size="small" color={colors.primary} /> : <FontAwesome5 name="microphone" size={16} color={colors.primary} />}
                    </Pressable>
                  )}
                  <TextInput
                    style={styles.input}
                    value={input}
                    onChangeText={setInput}
                    placeholder={t('tutor.session.placeholder')}
                    placeholderTextColor={colors.textMuted}
                    editable={!sending && !transcribing}
                    multiline
                  />
                  <Pressable style={[styles.sendButton, !canSend && styles.disabled]} onPress={() => send(input)} disabled={!canSend} accessibilityRole="button">
                    <Text style={styles.sendText}>{t('tutor.session.send')}</Text>
                  </Pressable>
                </>
              )}
            </View>
          )}
        </KeyboardAvoidingView>
      )}

      <Modal visible={citation !== null} transparent animationType="fade" onRequestClose={() => setCitation(null)}>
        <Pressable style={styles.backdrop} onPress={() => setCitation(null)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <Text style={styles.sheetLabel}>{t('tutor.session.fromTextbook')}</Text>
            <Text style={styles.sheetText} selectable>
              {citation?.citation}
            </Text>
            {citation?.pageFrom != null && <Text style={styles.sheetHint}>{t('tutor.session.page', { page: citation.pageFrom })}</Text>}
            <Pressable style={styles.secondaryButton} onPress={() => setCitation(null)}>
              <Text style={styles.secondaryButtonText}>{t('common.done')}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  board: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: tints.mint.bg,
    gap: 2,
  },
  boardStep: { fontFamily: fonts.bodySemibold, fontSize: 12, color: tints.mint.fg },
  boardLine: { fontFamily: fonts.bodySemibold, fontSize: 15, lineHeight: 21, color: colors.textPrimary },
  root: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  loading: { marginTop: spacing.xxl },
  headerActions: { flexDirection: 'row', gap: spacing.sm },
  headerButtonOn: { backgroundColor: colors.primary },
  stageStrip: { flexDirection: 'row', gap: spacing.xs },
  stagePill: { flex: 1, borderRadius: radius.pill, paddingVertical: 5, alignItems: 'center', backgroundColor: colors.surface },
  stagePillActive: { backgroundColor: colors.primary },
  stageText: { fontFamily: fonts.bodySemibold, fontSize: 12, color: colors.textMuted },
  stageTextActive: { color: colors.white },
  listContent: { flexGrow: 1, padding: spacing.lg, paddingTop: spacing.sm },
  turn: { marginBottom: spacing.md, maxWidth: '88%' },
  turnMine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  turnTutor: { alignSelf: 'flex-start' },
  bubble: { borderRadius: radius.xl, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2 },
  bubbleMine: { backgroundColor: colors.primary, borderBottomRightRadius: radius.sm },
  bubbleTutor: { backgroundColor: tints.violet.bg, borderBottomLeftRadius: radius.sm },
  bubbleText: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.textPrimary },
  bubbleTextMine: { color: colors.white },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: tints.marigold.bg,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginBottom: spacing.xs,
  },
  noticeText: { flex: 1, fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: tints.marigold.fg },
  hintTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    backgroundColor: tints.marigold.bg,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    marginBottom: 4,
  },
  hintTagAnswer: { backgroundColor: tints.mint.bg },
  hintTagText: { fontFamily: fonts.bodySemibold, fontSize: 11, color: tints.marigold.fg },
  hintTagTextAnswer: { color: tints.mint.fg },
  justTellMeRow: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, alignItems: 'flex-end' },
  justTellMe: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  justTellMeText: { fontFamily: fonts.bodySemibold, fontSize: 13, color: colors.primary },
  diagnosticContent: { padding: spacing.lg, paddingTop: spacing.sm, gap: spacing.md },
  diagnosticHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  diagnosticTitle: { fontFamily: fonts.heading, fontSize: 18, lineHeight: 24, color: colors.textPrimary },
  diagnosticIntro: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.textSecondary },
  diagnosticProgress: { fontFamily: fonts.bodySemibold, fontSize: 13, color: colors.primary, paddingTop: 3 },
  diagnosticCard: { backgroundColor: colors.surface, borderRadius: radius.xxl, padding: spacing.lg, gap: spacing.sm },
  diagnosticNumber: { fontFamily: fonts.label, fontSize: 12, color: colors.textMuted },
  diagnosticStem: { fontFamily: fonts.bodySemibold, fontSize: 15, lineHeight: 22, color: colors.textPrimary, marginBottom: spacing.xs },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  optionCardPicked: { borderColor: colors.primary, backgroundColor: tints.violet.bg },
  optionKey: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  optionKeyPicked: { backgroundColor: colors.primary },
  optionKeyText: { fontFamily: fonts.headingMedium, fontSize: 12, color: colors.textSecondary },
  optionKeyTextPicked: { color: colors.white },
  optionText: { flex: 1, fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.textPrimary },
  optionTextPicked: { fontFamily: fonts.bodySemibold },
  resultsCard: { backgroundColor: colors.surface, borderRadius: radius.xxl, padding: spacing.md, marginBottom: spacing.md, gap: spacing.xs },
  resultsTitle: { fontFamily: fonts.headingMedium, fontSize: 14, color: colors.textPrimary, marginBottom: 2 },
  resultRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  resultText: { flex: 1, fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.textSecondary },
  citations: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
  citationChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: tints.sky.bg,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    maxWidth: 240,
  },
  citationText: { fontFamily: fonts.body, fontSize: 11, color: tints.sky.fg, flexShrink: 1 },
  thinkingRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, gap: spacing.sm },
  thinkingText: { fontFamily: fonts.body, color: colors.textMuted, fontSize: 13 },
  micNotice: { marginHorizontal: spacing.lg, marginBottom: spacing.sm, backgroundColor: tints.marigold.bg, borderRadius: radius.md, padding: spacing.sm },
  micNoticeText: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: tints.marigold.fg },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    padding: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
  micButton: { width: 44, height: 44, borderRadius: radius.lg, backgroundColor: tints.violet.bg, alignItems: 'center', justifyContent: 'center' },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    backgroundColor: colors.surfaceMuted,
    color: colors.textPrimary,
    fontFamily: fonts.body,
    fontSize: 15,
  },
  sendButton: { backgroundColor: colors.primary, borderRadius: radius.pill, paddingHorizontal: spacing.lg, minHeight: 44, justifyContent: 'center' },
  sendText: { color: colors.white, fontFamily: fonts.headingMedium, fontSize: 15 },
  disabled: { opacity: 0.5 },
  companionContent: { flexGrow: 1, alignItems: 'center', padding: spacing.lg, paddingTop: spacing.xl, gap: spacing.md },
  companionStage: { alignItems: 'center', justifyContent: 'center' },
  caption: {
    fontFamily: fonts.heading,
    fontSize: 18,
    lineHeight: 26,
    color: colors.textPrimary,
    textAlign: 'center',
    paddingHorizontal: spacing.sm,
  },
  companionHint: { fontFamily: fonts.body, fontSize: 13, color: colors.textMuted, textAlign: 'center' },
  companionControls: { alignItems: 'center', gap: spacing.md, marginTop: spacing.sm, alignSelf: 'stretch' },
  companionTapHint: { fontFamily: fonts.bodySemibold, fontSize: 13, color: colors.textSecondary },
  bigMic: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.primary,
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  bigMicRecording: { width: 84, height: 84, borderRadius: 42, backgroundColor: colors.error, alignItems: 'center', justifyContent: 'center' },
  justTellMeCenter: { alignSelf: 'center' },
  switchLink: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.sm },
  handsFree: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.primary,
    paddingVertical: 6,
    paddingHorizontal: spacing.md,
  },
  handsFreeOn: { backgroundColor: colors.primary },
  handsFreeText: { fontFamily: fonts.bodySemibold, fontSize: 13, color: colors.primary },
  handsFreeTextOn: { color: colors.white },
  switchLinkText: { fontFamily: fonts.bodySemibold, fontSize: 14, color: colors.primary },
  recordingRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  recordingDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.error },
  recordingText: { flex: 1, fontFamily: fonts.bodySemibold, fontSize: 14, color: colors.textPrimary },
  stopButton: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, backgroundColor: colors.error, borderRadius: radius.pill, paddingHorizontal: spacing.lg, minHeight: 44 },
  stopText: { color: colors.white, fontFamily: fonts.headingMedium, fontSize: 15 },
  endCard: { backgroundColor: tints.mint.bg, borderRadius: radius.xxl, padding: spacing.lg, marginTop: spacing.sm, gap: spacing.sm },
  endTitle: { fontFamily: fonts.heading, fontSize: 18, lineHeight: 24, color: colors.textPrimary },
  endSummary: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.textSecondary },
  xpBadge: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, alignSelf: 'flex-start', backgroundColor: colors.warningLight, borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: 4 },
  xpText: { fontFamily: fonts.bodySemibold, fontSize: 13, color: colors.warning },
  primaryButton: { backgroundColor: colors.primary, borderRadius: radius.pill, paddingVertical: spacing.md, alignItems: 'center', marginTop: spacing.xs },
  primaryButtonText: { color: colors.white, fontFamily: fonts.headingMedium, fontSize: 15 },
  secondaryButton: { alignItems: 'center', paddingVertical: spacing.sm },
  secondaryButtonText: { color: colors.primary, fontFamily: fonts.bodySemibold, fontSize: 15 },
  backdrop: { flex: 1, backgroundColor: 'rgba(30, 22, 51, 0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.sm,
  },
  sheetLabel: { fontFamily: fonts.label, fontSize: 13, color: tints.sky.fg },
  sheetText: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.textPrimary },
  sheetHint: { fontFamily: fonts.body, fontSize: 12, color: colors.textMuted },
});
