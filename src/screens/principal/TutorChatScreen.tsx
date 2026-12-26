import { FontAwesome5 } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { getErrorMessage } from '../../api/errorMessage';
import { getTutorChat, sendTutorChat, startTutorSession } from '../../api/tutor';
import type { TutorChatMessage, TutorCompanionProfile, TutorSuggestedChapter } from '../../api/types';
import { ConceptDiagram } from '../../components/tutor/ConceptDiagram';
import { normalizeVisual } from '../../utils/tutorVisual';
import { ErrorNotice } from '../../components/ErrorNotice';
import { ScreenHeader, headerButtonStyle } from '../../components/ScreenHeader';
import { COMPANION_PALETTES, type CompanionState } from '../../components/TutorCompanion';
import { TutorAvatar } from '../../components/tutor/TutorAvatar';
import { useSchoolId } from '../../context/SchoolContext';
import { useComposerBottomPadding } from '../../hooks/useComposerBottomPadding';
import { useKeyboardInset } from '../../hooks/useKeyboardInset';
import { useTutorVoiceInput } from '../../hooks/useTutorVoiceInput';
import { colors, radius, spacing, tints } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import type { PrincipalStackParamList } from '../../types/principal';
import { HANDS_FREE_SUPPORTED, readHandsFree, writeHandsFree } from '../../utils/handsFree';
import { speechLanguageFor } from '../../utils/tutor';
import { speakTutor, stopTutorSpeech } from '../../utils/tutorSpeech';

type Props = NativeStackScreenProps<PrincipalStackParamList, 'TutorChat'>;

/** The server's limit on one chat message. */
const MAX_MESSAGE_CHARS = 2000;
const SPEECH_RATE = 0.95;
/** The web build has no recorder metering, so listening cannot stop by itself there. */
/** The id of the last companion line read aloud, so opening the chat again does not re-read it. */
const lastSpokenKey = (schoolId: string) => `tutor.chat.lastSpoken:${schoolId}`;

async function readItem(key: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeItem(key: string, value: string) {
  try {
    AsyncStorage.setItem(key, value).catch(() => {});
  } catch {
    /* storage unavailable: the preference just isn't remembered */
  }
}

/** Adds messages the thread doesn't have yet, keeping it oldest first. */
function mergeMessages(current: TutorChatMessage[], incoming: TutorChatMessage[]): TutorChatMessage[] {
  const seen = new Set(current.map((m) => m.id));
  const added = incoming.filter((m) => !seen.has(m.id));
  if (added.length === 0) return current;
  return [...current, ...added].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/**
 * The open conversation with the student's companion (workspace specs/ai-tutor-companion-chat): no
 * chapter to pick first, just talk. Typing or voice in; the companion's replies can be read aloud,
 * and in hands-free mode listening starts again by itself after each reply is spoken. When the
 * companion suggests a chapter, a chip opens the usual chapter session.
 */
export function TutorChatScreen({ navigation }: Props) {
  const { t } = useTranslation();
  const schoolId = useSchoolId();
  const androidKeyboardInset = useKeyboardInset(Platform.OS === 'android');
  const composerBottomPadding = useComposerBottomPadding();

  const [messages, setMessages] = useState<TutorChatMessage[]>([]);
  const [companion, setCompanion] = useState<TutorCompanionProfile | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [suggested, setSuggested] = useState<TutorSuggestedChapter | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [input, setInput] = useState('');
  // Measured header height so the keyboard-avoider offsets by it on iOS (the composer sits below the
  // custom ScreenHeader; without this the input hides behind the keyboard).
  const [headerHeight, setHeaderHeight] = useState(0);
  // The student's line, shown straight away while the reply is on its way.
  const [pending, setPending] = useState<TutorChatMessage | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  // Read from speech callbacks, which outlive the render that started them.
  const handsFreeRef = useRef(false);
  const speakingRef = useRef(false);
  const activeRef = useRef(true);
  const sendingRef = useRef(false);
  const listenAgainRef = useRef<() => void>(() => {});
  // The server's natural voice (naturalVoiceAvailable), from the voice-input hook's access call.
  const naturalVoiceRef = useRef(false);

  const name = companion?.name ?? t('tutor.home.unnamed');
  const look = companion?.look ?? 'VIOLET';

  const setSpeakingBoth = useCallback((on: boolean) => {
    speakingRef.current = on;
    setSpeaking(on);
  }, []);

  /** Reads a companion line aloud; in hands-free mode, listening starts again once it finishes. */
  const speak = useCallback(
    (message: TutorChatMessage) => {
      writeItem(lastSpokenKey(schoolId), message.id);
      speakTutor(message.content, {
        schoolId,
        natural: naturalVoiceRef.current,
        language: speechLanguageFor(message.content),
        rate: SPEECH_RATE,
        onDone: () => {
          setSpeakingBoth(false);
          if (handsFreeRef.current && activeRef.current) listenAgainRef.current();
        },
        // Stopped by a tap or by leaving: no listening after that.
        onStopped: () => setSpeakingBoth(false),
        onError: () => setSpeakingBoth(false),
      });
      // After speakTutor: it stops the line before, whose onStopped clears the flag.
      setSpeakingBoth(true);
    },
    [schoolId, setSpeakingBoth],
  );

  const stopSpeaking = useCallback(() => {
    if (!speakingRef.current) return;
    stopTutorSpeech();
    setSpeakingBoth(false);
  }, [setSpeakingBoth]);

  const send = useCallback(
    async (text: string, viaVoice: boolean) => {
      const content = text.trim().slice(0, MAX_MESSAGE_CHARS);
      if (!content || sendingRef.current) return;
      stopSpeaking();
      sendingRef.current = true;
      setPending({ id: `local-${Date.now()}`, role: 'STUDENT', content, createdAt: new Date().toISOString(), citations: [] });
      setInput('');
      setSending(true);
      setSendError(null);
      try {
        const result = await sendTutorChat(schoolId, content);
        setMessages((prev) => mergeMessages(prev, [result.studentMessage, result.reply]));
        // Reflect the latest reply: show its suggestion, or clear a stale one when it has none.
        setSuggested(result.suggestedChapter ?? null);
        // A spoken question gets a spoken answer even with hands-free off.
        if (activeRef.current && (handsFreeRef.current || viaVoice)) speak(result.reply);
      } catch (e) {
        setSendError(getErrorMessage(e));
        setInput(content);
      } finally {
        sendingRef.current = false;
        setPending(null);
        setSending(false);
      }
    },
    [schoolId, speak, stopSpeaking],
  );

  const voice = useTutorVoiceInput({
    schoolId,
    autoStop: handsFree,
    busy: sending,
    onTranscript: (spoken) => send(spoken, true),
  });
  const { recording, transcribing, micHidden, naturalVoice, startRecording, stopRecording, cancelRecording } = voice;

  useEffect(() => {
    naturalVoiceRef.current = naturalVoice;
  }, [naturalVoice]);

  useEffect(() => {
    listenAgainRef.current = () => {
      if (!micHidden && !recording && !transcribing && !sendingRef.current) void startRecording();
    };
  }, [micHidden, recording, transcribing, startRecording]);

  // First page of the thread plus the hands-free preference; the day's greeting (the newest
  // companion line) is read aloud on open only in hands-free mode, and only once.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const pref = (await readHandsFree(schoolId)) === true;
      try {
        const thread = await getTutorChat(schoolId);
        if (cancelled) return;
        setMessages(thread.messages);
        setCompanion(thread.companion);
        setHasMore(thread.hasMore);
        setSuggested(thread.suggestedChapter);
        handsFreeRef.current = pref;
        setHandsFree(pref);
        const newest = thread.messages[thread.messages.length - 1];
        if (pref && newest?.role === 'COMPANION' && (await readItem(lastSpokenKey(schoolId))) !== newest.id && !cancelled && activeRef.current) {
          speak(newest);
        }
      } catch (e) {
        if (!cancelled) setLoadError(getErrorMessage(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [schoolId, speak]);

  // Leaving the screen silences the companion and drops a clip in progress.
  useEffect(() => {
    const offBlur = navigation.addListener('blur', () => {
      activeRef.current = false;
      stopTutorSpeech();
      setSpeakingBoth(false);
      void cancelRecording();
    });
    const offFocus = navigation.addListener('focus', () => {
      activeRef.current = true;
    });
    return () => {
      offBlur();
      offFocus();
    };
  }, [navigation, cancelRecording, setSpeakingBoth]);

  useEffect(
    () => () => {
      activeRef.current = false;
      stopTutorSpeech();
    },
    [],
  );

  const toggleHandsFree = () => {
    const next = !handsFree;
    handsFreeRef.current = next;
    setHandsFree(next);
    writeHandsFree(schoolId, next);
    if (!next) {
      void cancelRecording();
    } else if (!micHidden && !recording && !sending && !transcribing) {
      // Switching it on starts listening straight away.
      stopSpeaking();
      void startRecording();
    }
  };

  const loadEarlier = async () => {
    const oldest = messages[0];
    if (!oldest || loadingEarlier) return;
    setLoadingEarlier(true);
    try {
      const page = await getTutorChat(schoolId, { before: oldest.createdAt });
      setMessages((prev) => mergeMessages(prev, page.messages));
      setHasMore(page.hasMore);
    } catch (e) {
      setSendError(getErrorMessage(e));
    } finally {
      setLoadingEarlier(false);
    }
  };

  // The suggested chapter opens the usual session flow, as the companion home does.
  const studyChapter = async () => {
    if (!suggested || starting) return;
    stopSpeaking();
    void cancelRecording();
    if (suggested.activeSessionId) {
      navigation.navigate('TutorSession', { sessionId: suggested.activeSessionId });
      return;
    }
    setStarting(true);
    setSendError(null);
    try {
      const session = await startTutorSession(schoolId, suggested.chapterId, 'VOICE');
      navigation.navigate('TutorSession', { sessionId: session.id, session });
    } catch (e) {
      setSendError(getErrorMessage(e));
    } finally {
      setStarting(false);
    }
  };

  const companionState: CompanionState = recording ? 'listening' : sending || transcribing ? 'thinking' : speaking ? 'speaking' : 'idle';
  const status = recording
    ? t('tutor.chat.statusListening', { seconds: voice.seconds })
    : sending || transcribing
      ? t('tutor.chat.statusThinking')
      : speaking
        ? t('tutor.chat.statusSpeaking')
        : t('tutor.chat.statusIdle');

  // Newest first for the inverted list, so the latest line sits just above the composer.
  const shown = (pending ? [...messages, pending] : messages).slice().reverse();
  const canSend = !!input.trim() && !sending && !recording && !transcribing;
  const palette = COMPANION_PALETTES[look];

  // The most recent companion line, so only its diagram animates in step with the spoken reply.
  const newestCompanionId = useMemo(
    () => [...messages].reverse().find((m) => m.role === 'COMPANION')?.id ?? null,
    [messages],
  );

  const renderMessage = ({ item }: { item: TutorChatMessage }) => {
    const mine = item.role === 'STUDENT';
    const visual = mine ? null : normalizeVisual(item.visual);
    return (
      <View style={[styles.turn, mine ? styles.turnMine : styles.turnCompanion]} testID={`tutor-chat-message-${item.id}`}>
        {visual && <ConceptDiagram visual={visual} playing={speaking && item.id === newestCompanionId} />}
        <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleCompanion]}>
          <Text selectable style={[styles.bubbleText, mine && styles.bubbleTextMine]}>
            {item.content}
          </Text>
        </View>
        {!mine &&
          item.citations.map((c, i) => (
            <Text key={`${c.bookTitle}-${c.chapterTitle}-${i}`} style={styles.citation} numberOfLines={1}>
              {t('tutor.chat.from', { book: c.bookTitle, chapter: c.chapterTitle })}
            </Text>
          ))}
      </View>
    );
  };

  const typing = sending ? (
    <View style={[styles.turn, styles.turnCompanion]} testID="tutor-chat-typing">
      <View style={[styles.bubble, styles.bubbleCompanion, styles.typingBubble]}>
        <ActivityIndicator size="small" color={tints.violet.fg} />
        <Text style={styles.typingText}>{t('tutor.chat.typing', { name })}</Text>
      </View>
    </View>
  ) : null;

  const earlier = hasMore ? (
    <Pressable
      style={styles.earlier}
      onPress={() => void loadEarlier()}
      disabled={loadingEarlier}
      accessibilityRole="button"
      accessibilityLabel={t('tutor.chat.loadEarlier')}
      testID="tutor-chat-earlier"
    >
      {loadingEarlier ? <ActivityIndicator size="small" color={colors.primary} /> : <Text style={styles.earlierText}>{t('tutor.chat.loadEarlier')}</Text>}
    </Pressable>
  ) : null;

  return (
    <View style={styles.root}>
      <View onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}>
      <ScreenHeader
        title={name}
        subtitle={t('tutor.home.subtitle')}
        onBack={() => navigation.goBack()}
        rightAction={
          HANDS_FREE_SUPPORTED && !micHidden ? (
            <Pressable
              style={[headerButtonStyle, handsFree && styles.headerButtonOn]}
              onPress={toggleHandsFree}
              accessibilityRole="switch"
              accessibilityState={{ checked: handsFree }}
              accessibilityLabel={handsFree ? t('tutor.chat.handsFreeTurnOff') : t('tutor.chat.handsFreeTurnOn', { name })}
              testID="tutor-chat-hands-free"
            >
              <FontAwesome5 name="assistive-listening-systems" size={16} color={handsFree ? colors.white : colors.textPrimary} />
            </Pressable>
          ) : undefined
        }
      >
        <View style={[styles.stage, { backgroundColor: palette.face }]}>
          <View style={[styles.halo, { backgroundColor: palette.body }]} />
          <TutorAvatar state={companionState} size={84} look={look} character={companion?.character} />
          <View style={styles.stageText}>
            <View style={styles.statusRow}>
              <View style={[styles.statusDot, { backgroundColor: recording ? colors.error : palette.body }]} />
              <Text style={styles.statusText} accessibilityLiveRegion="polite" testID="tutor-chat-status">
                {status}
              </Text>
            </View>
            {handsFree ? <Text style={styles.stageHint}>{t('tutor.home.handsFreeOn', { name })}</Text> : null}
            {speaking ? (
              <Pressable style={styles.stopSpeaking} onPress={stopSpeaking} accessibilityRole="button" accessibilityLabel={t('tutor.chat.stopSpeaking')}>
                <FontAwesome5 name="volume-mute" size={11} color={colors.primary} />
                <Text style={styles.stopSpeakingText}>{t('tutor.chat.stopSpeaking')}</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </ScreenHeader>
      </View>

      {loading ? (
        <ActivityIndicator color={colors.primary} style={styles.loading} />
      ) : loadError ? (
        <ErrorNotice message={loadError} inset />
      ) : (
        <KeyboardAvoidingView
          style={[styles.flex, { paddingBottom: androidKeyboardInset }]}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          keyboardVerticalOffset={headerHeight}
        >
          {shown.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyText}>{t('tutor.chat.empty', { name })}</Text>
            </View>
          ) : (
            <FlatList
              inverted
              style={styles.flex}
              data={shown}
              keyExtractor={(item) => item.id}
              renderItem={renderMessage}
              contentContainerStyle={styles.listContent}
              keyboardShouldPersistTaps="handled"
              ListHeaderComponent={typing ?? undefined}
              ListFooterComponent={earlier ?? undefined}
              testID="tutor-chat-list"
            />
          )}

          {sendError ? <ErrorNotice message={sendError} inset /> : null}
          {voice.micNotice ? (
            <View style={styles.micNotice}>
              <Text style={styles.micNoticeText}>{voice.micNotice}</Text>
            </View>
          ) : null}

          {suggested ? (
            <View style={styles.chipRow}>
              <Pressable
                style={[styles.studyChip, starting && styles.disabled]}
                onPress={() => void studyChapter()}
                disabled={starting}
                accessibilityRole="button"
                accessibilityLabel={t('tutor.chat.study', { chapter: suggested.chapterTitle, name })}
                testID="tutor-chat-study"
              >
                {starting ? <ActivityIndicator size="small" color={tints.violet.fg} /> : <FontAwesome5 name="book-open" size={12} color={tints.violet.fg} />}
                <Text style={styles.studyChipText} numberOfLines={1}>
                  {t('tutor.chat.study', { chapter: suggested.chapterTitle, name })}
                </Text>
              </Pressable>
            </View>
          ) : null}

          <View style={[styles.inputRow, { paddingBottom: composerBottomPadding }]}>
            {recording ? (
              <View style={styles.recordingRow}>
                <View style={styles.recordingDot} />
                <Text style={styles.recordingText}>{t('tutor.session.recording', { seconds: voice.seconds })}</Text>
                <Pressable
                  style={styles.stopButton}
                  onPress={() => void stopRecording()}
                  accessibilityRole="button"
                  accessibilityLabel={t('tutor.chat.stopListening')}
                  testID="tutor-chat-stop"
                >
                  <FontAwesome5 name="stop" size={12} color={colors.white} />
                  <Text style={styles.stopText}>{t('tutor.session.stop')}</Text>
                </Pressable>
              </View>
            ) : (
              <>
                {!micHidden && (
                  <Pressable
                    style={[styles.micButton, (transcribing || sending) && styles.disabled]}
                    onPress={() => void startRecording()}
                    disabled={transcribing || sending}
                    accessibilityRole="button"
                    accessibilityLabel={t('tutor.chat.speak', { name })}
                    testID="tutor-chat-mic"
                  >
                    {transcribing ? <ActivityIndicator size="small" color={colors.primary} /> : <FontAwesome5 name="microphone" size={16} color={colors.primary} />}
                  </Pressable>
                )}
                <TextInput
                  style={styles.input}
                  value={input}
                  onChangeText={setInput}
                  placeholder={t('tutor.chat.placeholder', { name })}
                  placeholderTextColor={colors.textMuted}
                  editable={!sending && !transcribing}
                  maxLength={MAX_MESSAGE_CHARS}
                  multiline
                  accessibilityLabel={t('tutor.chat.placeholder', { name })}
                  testID="tutor-chat-input"
                />
                <Pressable
                  style={[styles.sendButton, !canSend && styles.disabled]}
                  onPress={() => void send(input, false)}
                  disabled={!canSend}
                  accessibilityRole="button"
                  accessibilityLabel={t('tutor.chat.send')}
                  testID="tutor-chat-send"
                >
                  <FontAwesome5 name="paper-plane" size={15} color={colors.white} />
                </Pressable>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  loading: { marginTop: spacing.xxl },
  headerButtonOn: { backgroundColor: colors.primary },
  stage: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radius.xxl,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    overflow: 'hidden',
  },
  halo: { position: 'absolute', width: 140, height: 140, borderRadius: 70, left: -30, top: -30, opacity: 0.1 },
  stageText: { flex: 1, gap: 2 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { fontFamily: fonts.bodySemibold, fontSize: 15, color: colors.textPrimary },
  stageHint: { fontFamily: fonts.body, fontSize: 12, lineHeight: 16, color: colors.textSecondary },
  stopSpeaking: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    alignSelf: 'flex-start',
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    marginTop: spacing.xs,
  },
  stopSpeakingText: { fontFamily: fonts.bodySemibold, fontSize: 12, color: colors.primary },
  listContent: { flexGrow: 1, padding: spacing.lg, paddingTop: spacing.sm },
  turn: { marginBottom: spacing.md, maxWidth: '88%' },
  turnMine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  turnCompanion: { alignSelf: 'flex-start' },
  bubble: { borderRadius: radius.xl, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2 },
  bubbleMine: { backgroundColor: colors.primary, borderBottomRightRadius: radius.sm },
  bubbleCompanion: { backgroundColor: tints.violet.bg, borderBottomLeftRadius: radius.sm },
  bubbleText: { fontFamily: fonts.body, fontSize: 16, lineHeight: 23, color: colors.textPrimary },
  bubbleTextMine: { color: colors.onPrimary },
  citation: { fontFamily: fonts.body, fontSize: 12, color: colors.textMuted, marginTop: 4, marginLeft: spacing.xs },
  typingBubble: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  typingText: { fontFamily: fonts.body, fontSize: 14, color: tints.violet.fg },
  earlier: { alignSelf: 'center', paddingVertical: spacing.sm, paddingHorizontal: spacing.lg, marginBottom: spacing.sm },
  earlierText: { fontFamily: fonts.bodySemibold, fontSize: 14, color: colors.primary },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  emptyText: { fontFamily: fonts.body, fontSize: 16, color: colors.textSecondary, textAlign: 'center' },
  micNotice: { marginHorizontal: spacing.lg, marginBottom: spacing.sm, backgroundColor: tints.marigold.bg, borderRadius: radius.md, padding: spacing.sm },
  micNoticeText: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: tints.marigold.fg },
  chipRow: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  studyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    alignSelf: 'flex-start',
    maxWidth: '100%',
    backgroundColor: tints.violet.bg,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  studyChipText: { flexShrink: 1, fontFamily: fonts.bodySemibold, fontSize: 14, color: tints.violet.fg },
  disabled: { opacity: 0.6 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    backgroundColor: colors.background,
  },
  micButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: tints.violet.bg },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.textPrimary,
  },
  sendButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  recordingRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.errorLight,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    minHeight: 44,
  },
  recordingDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.error },
  recordingText: { flex: 1, fontFamily: fonts.bodySemibold, fontSize: 14, color: colors.error },
  stopButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.error,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  stopText: { fontFamily: fonts.bodySemibold, fontSize: 13, color: colors.white },
});
