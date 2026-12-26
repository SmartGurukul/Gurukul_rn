import { FontAwesome5 } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { getErrorMessage } from '../../api/errorMessage';
import { getMyTutorAccess, getMyTutorCompanion, getMyTutorToday, startTutorSession } from '../../api/tutor';
import type { TutorAccess, TutorCompanionHome, TutorTodayLesson } from '../../api/types';
import { ErrorNotice } from '../../components/ErrorNotice';
import { ScreenContainer } from '../../components/ScreenContainer';
import { ScreenHeader, headerButtonStyle } from '../../components/ScreenHeader';
import { COMPANION_PALETTES } from '../../components/TutorCompanion';
import { TutorAvatar } from '../../components/tutor/TutorAvatar';
import { useAuth } from '../../context/AuthContext';
import { useSchoolId } from '../../context/SchoolContext';
import { colors, radius, spacing, tints } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import type { PrincipalStackParamList } from '../../types/principal';
import { markTutorStarted } from '../../utils/activation';
import { accessReasonKey } from '../../utils/tutor';

type Props = NativeStackScreenProps<PrincipalStackParamList, 'TutorHome'>;

/**
 * The companion home (workspace specs/ai-tutor-companion): the student's named tutor lives here. It
 * greets them with the day's check-in, shows the streak and this week's sessions. The big button
 * opens the open conversation with the companion (specs/ai-tutor-companion-chat); a second one starts
 * (or resumes) a voice session on the chapter it suggests. Subjects, the weekly quiz, past
 * sessions and "what it remembers" are a row of links below. Until the student hatches a companion,
 * the character sits unnamed with a "Meet your tutor" button.
 *
 * Above it all, "In class" lists the chapters the student's teachers marked as being taught now
 * (workspace specs/tutor-class-lessons-voice), today's timetable first; tapping one starts or resumes
 * a session on it. The section is left out when there is nothing marked or the call fails.
 */
export function TutorHomeScreen({ navigation, embedded }: Props & { embedded?: boolean }) {
  const { t } = useTranslation();
  const schoolId = useSchoolId();
  const { session } = useAuth();
  // Reaching the tutor home counts as "started learning": clears the first-login activation nudge.
  useEffect(() => {
    if (session?.ownerId) markTutorStarted(session.ownerId).catch(() => {});
  }, [session?.ownerId]);
  const [home, setHome] = useState<TutorCompanionHome | null>(null);
  const [access, setAccess] = useState<TutorAccess | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [lessons, setLessons] = useState<TutorTodayLesson[]>([]);
  const [startingLesson, setStartingLesson] = useState<string | null>(null);
  const [lessonError, setLessonError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    // "In class" is extra: a failure (an older server, no access) only hides the section.
    void getMyTutorToday(schoolId)
      // The server already sorts today's first; keep that order and make sure of it.
      .then((res) => setLessons([...(res?.lessons ?? [])].sort((x, y) => Number(y.today) - Number(x.today))))
      .catch(() => setLessons([]));
    try {
      const [homeRes, accessRes] = await Promise.all([getMyTutorCompanion(schoolId), getMyTutorAccess(schoolId)]);
      setHome(homeRes);
      setAccess(accessRes);
    } catch (e) {
      setError(getErrorMessage(e));
    }
  }, [schoolId]);

  useEffect(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load]);

  useEffect(() => navigation.addListener('focus', () => void load()), [navigation, load]);

  const companion = home?.companion ?? null;
  const name = companion?.name ?? t('tutor.home.unnamed');
  const look = companion?.look ?? 'VIOLET';
  const allowed = access?.allowed ?? false;
  const next = home?.suggestedChapter ?? null;

  const study = async () => {
    if (!next || starting) return;
    if (next.activeSessionId) {
      navigation.navigate('TutorSession', { sessionId: next.activeSessionId });
      return;
    }
    setStarting(true);
    setStartError(null);
    try {
      const session = await startTutorSession(schoolId, next.chapterId, 'VOICE');
      navigation.navigate('TutorSession', { sessionId: session.id, session });
    } catch (e) {
      setStartError(getErrorMessage(e));
    } finally {
      setStarting(false);
    }
  };

  const openLesson = async (lesson: TutorTodayLesson) => {
    if (startingLesson) return;
    if (lesson.activeSessionId) {
      navigation.navigate('TutorSession', { sessionId: lesson.activeSessionId });
      return;
    }
    if (!lesson.ingested) return;
    setStartingLesson(lesson.chapterId);
    setLessonError(null);
    try {
      const session = await startTutorSession(schoolId, lesson.chapterId, 'VOICE');
      navigation.navigate('TutorSession', { sessionId: session.id, session });
    } catch (e) {
      setLessonError(getErrorMessage(e));
    } finally {
      setStartingLesson(null);
    }
  };

  const inClass =
    allowed && lessons.length > 0 ? (
      <View style={styles.inClass} testID="tutor-home-in-class">
        <Text style={styles.inClassTitle}>{t('tutor.home.inClass.title')}</Text>
        {lessons.map((lesson) => {
          const busy = startingLesson === lesson.chapterId;
          const canOpen = !!lesson.activeSessionId || lesson.ingested;
          const label = lesson.activeSessionId ? t('tutor.home.inClass.resume') : t('tutor.home.inClass.start');
          return (
            <View key={`${lesson.subjectId}-${lesson.chapterId}`} style={styles.lessonCard} testID={`tutor-home-lesson-${lesson.chapterId}`}>
              <View style={styles.lessonText}>
                <Text style={[styles.lessonWhen, lesson.today && styles.lessonWhenToday]}>
                  {lesson.today ? t('tutor.home.inClass.today') : t('tutor.home.inClass.recent')}
                  {' · '}
                  {lesson.subjectName}
                </Text>
                <Text style={styles.lessonChapter} numberOfLines={2}>
                  {t('tutor.home.inClass.chapter', { number: lesson.chapterNumber, title: lesson.chapterTitle })}
                </Text>
                {!canOpen ? <Text style={styles.lessonNote}>{t('tutor.home.inClass.notReady')}</Text> : null}
              </View>
              <Pressable
                style={[styles.lessonButton, (!canOpen || busy) && styles.disabled]}
                onPress={() => void openLesson(lesson)}
                disabled={!canOpen || busy || !!startingLesson}
                accessibilityRole="button"
                accessibilityLabel={`${label}: ${lesson.chapterTitle}`}
                accessibilityState={{ disabled: !canOpen || busy }}
                testID={`tutor-home-lesson-open-${lesson.chapterId}`}
              >
                {busy ? <ActivityIndicator color={colors.white} size="small" /> : <Text style={styles.lessonButtonText}>{label}</Text>}
              </Pressable>
            </View>
          );
        })}
        {lessonError ? <ErrorNotice message={lessonError} /> : null}
      </View>
    ) : null;

  const talkLabel = companion ? t('tutor.home.talk', { name }) : t('tutor.home.talkDefault');
  const studyLabel = next?.activeSessionId
    ? t('tutor.home.resume', { name })
    : t('tutor.chat.study', { chapter: next?.chapterTitle ?? '', name });
  // The main thing to do here: just talk to the companion (specs/ai-tutor-companion-chat).
  const talkButton = (
    <Pressable
      style={styles.primaryButton}
      onPress={() => navigation.navigate('TutorChat')}
      accessibilityRole="button"
      accessibilityLabel={talkLabel}
      testID="tutor-home-talk"
    >
      <FontAwesome5 name="comment-dots" size={16} color={colors.white} />
      <Text style={styles.primaryButtonText}>{talkLabel}</Text>
    </Pressable>
  );

  const links: { key: string; icon: string; label: string; onPress: () => void }[] = [
    { key: 'subjects', icon: 'book-open', label: t('tutor.home.subjects'), onPress: () => navigation.navigate('TutorSubjects') },
    { key: 'quiz', icon: 'clipboard-check', label: t('tutor.chapters.weeklyQuiz'), onPress: () => navigation.navigate('TutorQuiz') },
    { key: 'sessions', icon: 'history', label: t('tutor.sessions.title'), onPress: () => navigation.navigate('TutorSessions') },
    { key: 'memory', icon: 'brain', label: t('tutor.home.memory', { name }), onPress: () => navigation.navigate('TutorMemory') },
  ];

  return (
    <View style={styles.root}>
      {!embedded && (
        <ScreenHeader
          title={companion ? name : t('tutor.title')}
          subtitle={companion ? t('tutor.home.subtitle') : undefined}
          onBack={() => navigation.goBack()}
          rightAction={
            companion ? (
              <Pressable
                style={headerButtonStyle}
                onPress={() => navigation.navigate('TutorCompanionSetup', { first: false })}
                accessibilityRole="button"
                accessibilityLabel={t('tutor.home.edit')}
                testID="tutor-home-edit"
              >
                <FontAwesome5 name="pen" size={14} color={colors.textPrimary} />
              </Pressable>
            ) : undefined
          }
        />
      )}
      <ScreenContainer>
        {loading ? (
          <ActivityIndicator color={colors.primary} style={styles.loading} />
        ) : error ? (
          <ErrorNotice message={error} />
        ) : (
          <>
            {inClass}
            <View style={[styles.stage, { backgroundColor: COMPANION_PALETTES[look].face }]} testID="tutor-home-stage">
              <View style={[styles.halo, { backgroundColor: COMPANION_PALETTES[look].body }]} />
              <TutorAvatar state={allowed ? 'idle' : 'thinking'} size={188} look={look} character={companion?.character} />
              {companion && (
                <View style={styles.chips}>
                  <View style={styles.chip} testID="tutor-home-streak">
                    <FontAwesome5 name="fire" size={12} color={tints.marigold.fg} />
                    <Text style={styles.chipText}>{t('tutor.home.streak', { count: home?.streakDays ?? 0 })}</Text>
                  </View>
                  <View style={styles.chip}>
                    <FontAwesome5 name="calendar-check" size={12} color={tints.violet.fg} />
                    <Text style={styles.chipText}>{t('tutor.home.thisWeek', { count: home?.sessionsThisWeek ?? 0 })}</Text>
                  </View>
                </View>
              )}
            </View>

            <View style={styles.bubble} testID="tutor-home-checkin">
              <View style={styles.bubbleTail} />
              <Text style={styles.bubbleText}>{home?.checkIn}</Text>
            </View>

            {!companion ? (
              <>
                {allowed ? talkButton : null}
                <Pressable
                  style={allowed ? styles.secondaryButton : styles.primaryButton}
                  onPress={() => navigation.navigate('TutorCompanionSetup', { first: true })}
                  accessibilityRole="button"
                  accessibilityLabel={t('tutor.home.hatch')}
                  testID="tutor-home-hatch"
                >
                  <FontAwesome5 name="egg" size={16} color={allowed ? colors.primary : colors.white} />
                  <Text style={allowed ? styles.secondaryButtonText : styles.primaryButtonText}>{t('tutor.home.hatch')}</Text>
                </Pressable>
              </>
            ) : !allowed ? (
              <View style={[styles.locked, { backgroundColor: tints.marigold.bg }]} accessibilityRole="summary">
                <View style={styles.lockRow}>
                  <FontAwesome5 name="crown" size={14} color={tints.marigold.fg} />
                  <Text style={[styles.lockLabel, { color: tints.marigold.fg }]}>{t('tutor.access.premium')}</Text>
                </View>
                <Text style={styles.lockText}>{t(accessReasonKey(access?.reason))}</Text>
              </View>
            ) : (
              <>
                {talkButton}
                {next ? (
                  <>
                    <Pressable
                      style={[styles.secondaryButton, starting && styles.disabled]}
                      onPress={() => void study()}
                      disabled={starting}
                      accessibilityRole="button"
                      accessibilityLabel={studyLabel}
                      testID="tutor-home-study"
                    >
                      {starting ? <ActivityIndicator color={colors.primary} /> : <FontAwesome5 name="book-open" size={15} color={colors.primary} />}
                      <Text style={styles.secondaryButtonText} numberOfLines={2}>
                        {studyLabel}
                      </Text>
                    </Pressable>
                    <Text style={styles.nextHint} numberOfLines={2}>
                      {next.reason === 'IN_CLASS' ? `${t('tutor.home.inClass.now')} · ` : ''}
                      {next.subjectName} · {next.chapterTitle}
                    </Text>
                  </>
                ) : (
                  <Text style={styles.nextHint}>{t('tutor.home.pickChapter')}</Text>
                )}
                {startError ? <ErrorNotice message={startError} /> : null}
              </>
            )}

            <View style={styles.links}>
              {links.map((link) => (
                <Pressable key={link.key} style={styles.link} onPress={link.onPress} accessibilityRole="button" testID={`tutor-home-${link.key}`}>
                  <View style={styles.linkIcon}>
                    <FontAwesome5 name={link.icon} size={16} color={tints.violet.fg} />
                  </View>
                  <Text style={styles.linkText} numberOfLines={2}>
                    {link.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
      </ScreenContainer>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  loading: { marginTop: spacing.xxl },
  stage: {
    borderRadius: radius.xxl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
    alignItems: 'center',
    overflow: 'hidden',
  },
  halo: { position: 'absolute', width: 260, height: 260, borderRadius: 130, top: -70, opacity: 0.08 },
  chips: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingVertical: 6,
    paddingHorizontal: spacing.md,
  },
  chipText: { fontFamily: fonts.bodySemibold, fontSize: 13, color: colors.textPrimary },
  bubble: {
    backgroundColor: colors.surface,
    borderRadius: radius.xxl,
    padding: spacing.lg,
    marginTop: spacing.md,
    marginBottom: spacing.lg,
  },
  bubbleTail: {
    position: 'absolute',
    top: -8,
    left: '50%',
    marginLeft: -8,
    width: 16,
    height: 16,
    backgroundColor: colors.surface,
    transform: [{ rotate: '45deg' }],
  },
  bubbleText: { fontFamily: fonts.body, fontSize: 17, lineHeight: 25, color: colors.textPrimary, textAlign: 'center' },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: spacing.md + 2,
    paddingHorizontal: spacing.lg,
  },
  primaryButtonText: { fontFamily: fonts.headingMedium, fontSize: 17, color: colors.white },
  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: tints.violet.bg,
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.sm,
  },
  secondaryButtonText: { flexShrink: 1, fontFamily: fonts.headingMedium, fontSize: 15, color: colors.primary },
  disabled: { opacity: 0.6 },
  nextHint: { fontFamily: fonts.body, fontSize: 13, color: colors.textMuted, textAlign: 'center', marginTop: spacing.sm },
  locked: { borderRadius: radius.xxl, padding: spacing.lg, gap: spacing.xs },
  lockRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  lockLabel: { fontFamily: fonts.body, fontSize: 12, lineHeight: 16 },
  lockText: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.textSecondary },
  inClass: { gap: spacing.sm, marginBottom: spacing.lg },
  inClassTitle: { fontFamily: fonts.headingMedium, fontSize: 16, color: colors.textPrimary },
  lessonCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.xxl,
    padding: spacing.md,
  },
  lessonText: { flex: 1, gap: 2 },
  lessonWhen: { fontFamily: fonts.bodySemibold, fontSize: 12, color: colors.textMuted },
  lessonWhenToday: { color: tints.violet.fg },
  lessonChapter: { fontFamily: fonts.bodySemibold, fontSize: 15, lineHeight: 20, color: colors.textPrimary },
  lessonNote: { fontFamily: fonts.body, fontSize: 12, color: colors.textMuted },
  lessonButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    minWidth: 84,
    alignItems: 'center',
  },
  lessonButtonText: { fontFamily: fonts.headingMedium, fontSize: 14, color: colors.white },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xl },
  link: {
    width: '48%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.xxl,
    padding: spacing.md,
  },
  linkIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: tints.violet.bg, alignItems: 'center', justifyContent: 'center' },
  linkText: { flex: 1, fontFamily: fonts.bodySemibold, fontSize: 14, lineHeight: 18, color: colors.textPrimary },
});
