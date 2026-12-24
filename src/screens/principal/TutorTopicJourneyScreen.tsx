import { FontAwesome5 } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { getErrorMessage } from '../../api/errorMessage';
import { getTutorChapterMap, startTutorSession } from '../../api/tutor';
import type { TutorChapterTopic, TutorKnowledgePoint, TutorSessionMode } from '../../api/types';
import { ErrorNotice } from '../../components/ErrorNotice';
import type { JourneyNode } from '../../components/JourneyPath';
import { JourneyPath } from '../../components/JourneyPath';
import { ScreenContainer } from '../../components/ScreenContainer';
import { ScreenHeader } from '../../components/ScreenHeader';
import { useSchoolId } from '../../context/SchoolContext';
import { colors, radius, spacing, tints } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import type { PrincipalStackParamList } from '../../types/principal';
import { masteryPercent } from '../../utils/tutor';
import { masteryColor, masteryLevel } from '../../utils/tutorReport';

type Props = NativeStackScreenProps<PrincipalStackParamList, 'TutorTopicJourney'>;

const TUTOR_ACCENT = { base: tints.violet.fg, light: tints.violet.bg };
const MASTERED = 0.8;

/**
 * The chapter's knowledge points as a strip of small chips, grey before the student has met a
 * point, red / marigold / green by mastery band. Tapping a chip opens its concept and one-liner.
 * Folded in from the old flat chapters screen so the per-point detail lives on the journey itself.
 */
function MasteryStrip({ points, onPick }: { points: TutorKnowledgePoint[]; onPick: (point: TutorKnowledgePoint) => void }) {
  const { t } = useTranslation();
  if (points.length === 0) return null;
  return (
    <View style={styles.mapCard} testID="tutor-mastery-strip">
      <Text style={styles.mapTitle}>{t('tutor.map.title')}</Text>
      <View style={styles.strip}>
        {points.map((point) => (
          <Pressable
            key={point.id}
            style={[styles.pointChip, { backgroundColor: masteryColor(masteryLevel(point.mastery)) }]}
            onPress={() => onPick(point)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t('tutor.map.chipLabel', { title: point.title, state: t(`tutorParent.mastery.${masteryLevel(point.mastery)}`) })}
            testID={`tutor-point-${point.id}`}
          />
        ))}
      </View>
      <Text style={styles.mapHint}>{t('tutor.map.legendHint')}</Text>
    </View>
  );
}

/**
 * A chapter's topics as a journey, with the chapter's knowledge-point mastery map above it. Tapping
 * a topic opens the Text / Voice choice and starts a session focused on that topic (topicId goes to
 * the backend, which plans around it). The current topic is the first one not yet mastered.
 */
export function TutorTopicJourneyScreen({ route, navigation }: Props) {
  const { chapterId, chapterNumber, chapterTitle, subjectName } = route.params;
  const { t } = useTranslation();
  const schoolId = useSchoolId();
  const [topics, setTopics] = useState<TutorChapterTopic[] | null>(null);
  const [points, setPoints] = useState<TutorKnowledgePoint[]>([]);
  const [point, setPoint] = useState<TutorKnowledgePoint | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState<TutorChapterTopic | null>(null);
  const [starting, setStarting] = useState<TutorSessionMode | null>(null);
  const [startError, setStartError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const map = await getTutorChapterMap(schoolId, chapterId);
      setTopics(map.topics);
      setPoints(map.points);
    } catch (e) {
      setError(getErrorMessage(e));
    }
  }, [schoolId, chapterId]);

  useEffect(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load]);

  useEffect(() => navigation.addListener('focus', () => void load()), [navigation, load]);

  const start = async (mode: TutorSessionMode) => {
    if (!picking || starting) return;
    setStarting(mode);
    setStartError(null);
    try {
      const session = await startTutorSession(schoolId, chapterId, mode, picking.topicId);
      setPicking(null);
      navigation.navigate('TutorSession', { sessionId: session.id, session });
    } catch (e) {
      setStartError(getErrorMessage(e));
    } finally {
      setStarting(null);
    }
  };

  const nodes = useMemo<JourneyNode[]>(() => {
    const list = topics ?? [];
    const currentId = list.find((topic) => topic.mastery === null || topic.mastery < MASTERED)?.topicId ?? null;
    return list.map((topic) => {
      const done = topic.mastery !== null && topic.mastery >= MASTERED;
      const tone: JourneyNode['tone'] = topic.topicId === currentId ? 'current' : done ? 'done' : 'upcoming';
      const ctaLabel = done
        ? t('tutor.journey.review')
        : topic.mastery !== null && topic.mastery > 0
          ? t('tutor.journey.continue')
          : t('tutor.journey.start');
      return {
        key: topic.topicId,
        tone,
        number: topic.number ?? null,
        icon: topic.number ? undefined : 'book-open',
        eyebrow: topic.number ? t('tutor.journey.topicEyebrow', { number: topic.number }) : t('tutor.journey.topicLabel'),
        title: topic.title,
        ctaLabel,
        ctaIcon: 'play',
        progress: topic.mastery,
        onPress: () => {
          setStartError(null);
          setPicking(topic);
        },
      };
    });
  }, [topics, t]);

  return (
    <View style={styles.root}>
      <ScreenHeader
        title={chapterTitle}
        subtitle={`${subjectName} · ${t('resources.chapterLabel', { n: chapterNumber })}`}
        onBack={() => navigation.goBack()}
      />
      <ScreenContainer>
        {loading ? (
          <ActivityIndicator color={colors.primary} style={styles.loading} />
        ) : error ? (
          <ErrorNotice message={error} />
        ) : (
          <>
            {startError && <ErrorNotice message={startError} />}
            {points.length > 0 && <MasteryStrip points={points} onPick={setPoint} />}
            {nodes.length === 0 ? (
              <ErrorNotice message={t('tutor.journey.noTopics')} />
            ) : (
              <JourneyPath nodes={nodes} accent={TUTOR_ACCENT} />
            )}
          </>
        )}
      </ScreenContainer>

      <Modal visible={point !== null} transparent animationType="fade" onRequestClose={() => setPoint(null)}>
        <Pressable style={styles.backdrop} onPress={() => setPoint(null)}>
          <Pressable style={styles.sheet} onPress={() => {}} testID="tutor-point-sheet">
            {point && (
              <>
                <View style={styles.pointHead}>
                  <View style={[styles.pointDot, { backgroundColor: masteryColor(masteryLevel(point.mastery)) }]} />
                  <Text style={styles.pointState}>
                    {point.mastery === null
                      ? t('tutorParent.mastery.none')
                      : t('tutor.map.mastery', { percent: masteryPercent(point.mastery) ?? 0 })}
                  </Text>
                </View>
                <Text style={styles.sheetTitle}>{point.title}</Text>
                <Text style={styles.sheetText}>{point.description}</Text>
                {point.misconceptions.length > 0 && (
                  <Text style={styles.pointHint}>{t('tutor.map.misconceptions', { list: point.misconceptions.join(', ') })}</Text>
                )}
              </>
            )}
            <Pressable style={styles.cancel} onPress={() => setPoint(null)} accessibilityRole="button">
              <Text style={styles.cancelText}>{t('common.done')}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={picking !== null} transparent animationType="fade" onRequestClose={() => setPicking(null)}>
        <Pressable style={styles.backdrop} onPress={() => !starting && setPicking(null)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <Text style={styles.sheetTitle}>{picking?.title}</Text>
            <Text style={styles.sheetText}>{t('tutor.chapters.pickMode')}</Text>
            {(['TEXT', 'VOICE'] as const).map((mode) => (
              <Pressable
                key={mode}
                style={[styles.modeButton, starting && styles.modeDisabled]}
                disabled={!!starting}
                onPress={() => start(mode)}
                accessibilityRole="button"
              >
                <View style={styles.modeIcon}>
                  <FontAwesome5 name={mode === 'TEXT' ? 'keyboard' : 'microphone'} size={16} color={tints.violet.fg} />
                </View>
                <View style={styles.modeText}>
                  <Text style={styles.modeTitle}>{t(mode === 'TEXT' ? 'tutor.mode.text' : 'tutor.mode.voice')}</Text>
                  <Text style={styles.modeHint}>{t(mode === 'TEXT' ? 'tutor.mode.textHint' : 'tutor.mode.voiceHint')}</Text>
                </View>
                {starting === mode && <ActivityIndicator color={colors.primary} />}
              </Pressable>
            ))}
            <Pressable style={styles.cancel} onPress={() => setPicking(null)} disabled={!!starting}>
              <Text style={styles.cancelText}>{t('common.cancel')}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  loading: { marginTop: spacing.xxl },
  mapCard: { backgroundColor: colors.surface, borderRadius: radius.xxl, padding: spacing.lg, marginBottom: spacing.lg, gap: spacing.sm },
  mapTitle: { fontFamily: fonts.headingMedium, fontSize: 15, color: colors.textPrimary },
  strip: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  pointChip: { width: 20, height: 11, borderRadius: 3 },
  mapHint: { fontFamily: fonts.body, fontSize: 12, lineHeight: 16, color: colors.textMuted },
  backdrop: { flex: 1, backgroundColor: 'rgba(30, 22, 51, 0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.sm,
  },
  sheetTitle: { fontFamily: fonts.heading, fontSize: 18, lineHeight: 24, color: colors.textPrimary },
  sheetText: { fontFamily: fonts.body, fontSize: 14, color: colors.textSecondary, marginBottom: spacing.xs },
  pointHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  pointDot: { width: 10, height: 10, borderRadius: 5 },
  pointState: { fontFamily: fonts.label, fontSize: 12, color: colors.textSecondary },
  pointHint: { fontFamily: fonts.body, fontSize: 12, lineHeight: 16, color: colors.textMuted },
  modeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.md,
  },
  modeDisabled: { opacity: 0.5 },
  modeIcon: { width: 40, height: 40, borderRadius: 14, backgroundColor: tints.violet.bg, alignItems: 'center', justifyContent: 'center' },
  modeText: { flex: 1, gap: 2 },
  modeTitle: { fontFamily: fonts.headingMedium, fontSize: 15, color: colors.textPrimary },
  modeHint: { fontFamily: fonts.body, fontSize: 12, lineHeight: 16, color: colors.textMuted },
  cancel: { alignItems: 'center', paddingVertical: spacing.md },
  cancelText: { fontFamily: fonts.bodySemibold, fontSize: 15, color: colors.textSecondary },
});
