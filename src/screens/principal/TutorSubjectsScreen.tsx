import { FontAwesome5 } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { getErrorMessage } from '../../api/errorMessage';
import { getMyTutorAccess, getTutorChapters, listTutorSessions } from '../../api/tutor';
import type { Board, TutorAccess, TutorChapterOption, TutorSessionSummary } from '../../api/types';
import { ErrorNotice } from '../../components/ErrorNotice';
import { ScreenContainer } from '../../components/ScreenContainer';
import { ScreenHeader, headerButtonStyle } from '../../components/ScreenHeader';
import { TutorBoardChip } from '../../components/tutor/TutorBoardChip';
import { useSchoolId } from '../../context/SchoolContext';
import { colors, radius, spacing, tints } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import type { PrincipalStackParamList } from '../../types/principal';
import { subjectIcon } from '../../utils/resources';
import { accessReasonKey, activeSession, groupChaptersBySubject, masteryPercent } from '../../utils/tutor';

type Props = NativeStackScreenProps<PrincipalStackParamList, 'TutorSubjects'>;

/** Average mastery (0..1) across a subject's chapters that have one, else null. */
function subjectMastery(chapters: TutorChapterOption[]): number | null {
  const seen = chapters.map((c) => c.mastery).filter((m): m is number => m !== null);
  if (seen.length === 0) return null;
  return seen.reduce((sum, m) => sum + m, 0) / seen.length;
}

/**
 * The AI Tutor's front door: access (sessions left, or why it is locked), a running session to pick
 * up, this week's quiz, then the student's subjects as tiles. Tapping a subject opens its chapter
 * journey. Subjects with a chapter ready for the tutor come first.
 */
export function TutorSubjectsScreen({ navigation, embedded }: Props & { embedded?: boolean }) {
  const { t } = useTranslation();
  const schoolId = useSchoolId();
  const [access, setAccess] = useState<TutorAccess | null>(null);
  const [chapters, setChapters] = useState<TutorChapterOption[] | null>(null);
  const [grade, setGrade] = useState<number | null>(null);
  const [board, setBoard] = useState<Board | null>(null);
  const [current, setCurrent] = useState<TutorSessionSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [accessRes, chaptersRes, sessionsRes] = await Promise.all([
        getMyTutorAccess(schoolId),
        getTutorChapters(schoolId),
        listTutorSessions(schoolId).catch(() => ({ sessions: [] })),
      ]);
      setAccess(accessRes);
      setChapters(chaptersRes.chapters);
      setGrade(chaptersRes.grade);
      setBoard(chaptersRes.board ?? null);
      setCurrent(activeSession(sessionsRes.sessions));
    } catch (e) {
      setError(getErrorMessage(e));
    }
  }, [schoolId]);

  useEffect(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load]);

  useEffect(() => navigation.addListener('focus', () => void load()), [navigation, load]);

  const allowed = access?.allowed ?? false;
  const remaining = access?.entitlement?.sessionsRemaining ?? null;
  const groups = groupChaptersBySubject(chapters ?? []);
  // The board the books follow; an Open School student can change it (see TutorBoardChip).
  const boardChip = board ? <TutorBoardChip schoolId={schoolId} board={board} onChanged={load} /> : null;

  return (
    <View style={styles.root}>
      {!embedded && (
        <ScreenHeader
          title={t('tutor.title')}
          subtitle={grade ? t('tutor.chapters.grade', { grade }) : undefined}
          onBack={() => navigation.goBack()}
          rightAction={
            <Pressable
              style={headerButtonStyle}
              onPress={() => navigation.navigate('TutorSessions')}
              accessibilityRole="button"
              accessibilityLabel={t('tutor.sessions.title')}
            >
              <FontAwesome5 name="history" size={16} color={colors.textPrimary} />
            </Pressable>
          }
        >
          {boardChip}
        </ScreenHeader>
      )}
      <ScreenContainer>
        {loading ? (
          <ActivityIndicator color={colors.primary} style={styles.loading} />
        ) : error ? (
          <ErrorNotice message={error} />
        ) : (
          <>
            {embedded && boardChip ? <View style={styles.boardRow}>{boardChip}</View> : null}
            {allowed ? (
              <View style={[styles.hero, { backgroundColor: tints.violet.bg }]}>
                <Text style={[styles.heroLabel, { color: tints.violet.fg }]}>{t('tutor.chapters.sessionsLeft')}</Text>
                <Text style={styles.heroValue}>{remaining === null ? t('tutor.chapters.unlimited') : String(remaining)}</Text>
                {current && (
                  <Pressable
                    style={styles.heroButton}
                    onPress={() => navigation.navigate('TutorSession', { sessionId: current.id })}
                    accessibilityRole="button"
                  >
                    <FontAwesome5 name="play" size={12} color={colors.white} />
                    <Text style={styles.heroButtonText}>{t('tutor.chapters.continueSession')}</Text>
                    <Text style={styles.heroButtonHint} numberOfLines={1}>
                      {current.chapterTitle}
                    </Text>
                  </Pressable>
                )}
                <Pressable style={styles.quizLink} onPress={() => navigation.navigate('TutorQuiz')} accessibilityRole="button">
                  <FontAwesome5 name="clipboard-check" size={14} color={tints.violet.fg} />
                  <Text style={[styles.quizLinkText, { color: tints.violet.fg }]}>{t('tutor.chapters.weeklyQuiz')}</Text>
                  <Text style={[styles.chevron, { color: tints.violet.fg }]}>›</Text>
                </Pressable>
              </View>
            ) : (
              <View style={[styles.hero, { backgroundColor: tints.marigold.bg }]} accessibilityRole="summary">
                <View style={styles.lockRow}>
                  <FontAwesome5 name="crown" size={14} color={tints.marigold.fg} />
                  <Text style={[styles.heroLabel, { color: tints.marigold.fg }]}>{t('tutor.access.premium')}</Text>
                </View>
                <Text style={styles.lockTitle}>{t('tutor.access.lockedTitle')}</Text>
                <Text style={styles.lockText}>{t(accessReasonKey(access?.reason))}</Text>
              </View>
            )}

            <Text style={styles.sectionTitle}>{t('tutor.subjects.title')}</Text>
            {groups.length === 0 ? (
              <Text style={styles.empty}>{t('tutor.chapters.empty')}</Text>
            ) : (
              <View style={styles.tiles}>
                {groups.map((group) => {
                  const ready = group.chapters.some((c) => c.ingested);
                  const percent = masteryPercent(subjectMastery(group.chapters));
                  const disabled = !allowed;
                  return (
                    <Pressable
                      key={group.subjectKey}
                      style={[styles.tile, disabled && styles.tileDisabled]}
                      disabled={disabled}
                      onPress={() => navigation.navigate('TutorChapterJourney', { subjectKey: group.subjectKey, subjectName: group.subjectName })}
                      accessibilityRole="button"
                      testID={`tutor-subject-${group.subjectKey}`}
                    >
                      <View style={styles.tileIcon}>
                        <FontAwesome5 name={subjectIcon(group.subjectKey)} size={18} color={tints.violet.fg} />
                      </View>
                      <View style={styles.tileText}>
                        <Text style={styles.tileName} numberOfLines={2}>
                          {group.subjectName}
                        </Text>
                        <Text style={styles.tileMeta}>
                          {t('tutor.subjects.chapterCount', { count: group.chapters.length })}
                          {!ready ? ` · ${t('tutor.chapters.notReady')}` : ''}
                        </Text>
                        {percent !== null ? (
                          <View style={styles.masteryRow}>
                            <View style={styles.masteryTrack}>
                              <View style={[styles.masteryFill, { width: `${percent}%` }]} />
                            </View>
                            <Text style={styles.masteryText}>{t('tutor.chapters.mastery', { percent })}</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={styles.chevron}>›</Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </>
        )}
      </ScreenContainer>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  loading: { marginTop: spacing.xxl },
  boardRow: { flexDirection: 'row', marginBottom: spacing.md },
  hero: { borderRadius: radius.xxl, padding: spacing.lg, marginBottom: spacing.lg, gap: spacing.xs },
  heroLabel: { fontFamily: fonts.body, fontSize: 12, lineHeight: 16 },
  heroValue: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 34, color: colors.textPrimary },
  heroButton: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.lg,
  },
  heroButtonText: { fontFamily: fonts.headingMedium, fontSize: 15, color: colors.white },
  heroButtonHint: { flex: 1, fontFamily: fonts.body, fontSize: 12, color: colors.onPrimaryMuted, textAlign: 'right' },
  quizLink: { marginTop: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs },
  quizLinkText: { flex: 1, fontFamily: fonts.bodySemibold, fontSize: 14 },
  lockRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  lockTitle: { fontFamily: fonts.heading, fontSize: 18, lineHeight: 24, color: colors.textPrimary },
  lockText: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.textSecondary },
  sectionTitle: { fontFamily: fonts.headingMedium, fontSize: 15, color: colors.textPrimary, marginBottom: spacing.sm },
  empty: { fontFamily: fonts.body, color: colors.textMuted, textAlign: 'center', marginTop: spacing.xl, paddingHorizontal: spacing.xl },
  tiles: { gap: spacing.sm },
  tile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.xxl,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  tileDisabled: { opacity: 0.5 },
  tileIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: tints.violet.bg, alignItems: 'center', justifyContent: 'center' },
  tileText: { flex: 1, gap: 2 },
  tileName: { fontFamily: fonts.bodySemibold, fontSize: 16, lineHeight: 21, color: colors.textPrimary },
  tileMeta: { fontFamily: fonts.body, fontSize: 12, lineHeight: 16, color: colors.textMuted },
  masteryRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 2 },
  masteryTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.primaryLight, overflow: 'hidden' },
  masteryFill: { height: 6, borderRadius: 3, backgroundColor: colors.primaryBright },
  masteryText: { fontFamily: fonts.bodySemibold, fontSize: 12, color: colors.textSecondary, width: 36, textAlign: 'right' },
  chevron: { fontSize: 22, color: colors.textMuted, fontFamily: fonts.headingMedium },
});
