import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { getErrorMessage } from '../../api/errorMessage';
import { getMyTutorAccess, getTutorChapters } from '../../api/tutor';
import type { TutorChapterOption } from '../../api/types';
import { ErrorNotice } from '../../components/ErrorNotice';
import type { JourneyNode } from '../../components/JourneyPath';
import { JourneyPath } from '../../components/JourneyPath';
import { ScreenContainer } from '../../components/ScreenContainer';
import { ScreenHeader } from '../../components/ScreenHeader';
import { useSchoolId } from '../../context/SchoolContext';
import { colors, spacing, tints } from '../../theme/colors';
import type { PrincipalStackParamList } from '../../types/principal';
import { MASTERED } from '../../utils/tutor';

type Props = NativeStackScreenProps<PrincipalStackParamList, 'TutorChapterJourney'>;

const TUTOR_ACCENT = { base: tints.violet.fg, light: tints.violet.bg };

/** A subject's chapters as a journey, in chapter order; ones not ready yet (not ingested, or the
 * student is locked out) show greyed and locked in place. */
export function TutorChapterJourneyScreen({ route, navigation }: Props) {
  const { subjectKey, subjectName } = route.params;
  const { t } = useTranslation();
  const schoolId = useSchoolId();
  const [chapters, setChapters] = useState<TutorChapterOption[] | null>(null);
  const [allowed, setAllowed] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [chaptersRes, accessRes] = await Promise.all([
        getTutorChapters(schoolId),
        getMyTutorAccess(schoolId).catch(() => null),
      ]);
      setChapters(chaptersRes.chapters.filter((c) => c.subjectKey === subjectKey));
      if (accessRes) setAllowed(accessRes.allowed);
    } catch (e) {
      setError(getErrorMessage(e));
    }
  }, [schoolId, subjectKey]);

  useEffect(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load]);

  useEffect(() => navigation.addListener('focus', () => void load()), [navigation, load]);

  const nodes = useMemo<JourneyNode[]>(() => {
    const list = chapters ?? [];
    // The one bright chapter: the first ingested chapter the student has not yet mastered.
    const currentId = list.find((c) => c.ingested && (c.mastery === null || c.mastery < MASTERED))?.chapterId ?? null;
    return list.map((chapter) => {
      const ready = chapter.ingested && allowed;
      const done = chapter.ingested && chapter.mastery !== null && chapter.mastery >= MASTERED;
      const tone: JourneyNode['tone'] = !ready ? 'locked' : chapter.chapterId === currentId ? 'current' : done ? 'done' : 'upcoming';
      const ctaLabel = !ready
        ? t('tutor.chapters.notReady')
        : done
          ? t('tutor.journey.review')
          : chapter.mastery !== null && chapter.mastery > 0
            ? t('tutor.journey.continue')
            : t('tutor.journey.start');
      return {
        key: chapter.chapterId,
        tone,
        number: String(chapter.chapterNumber),
        eyebrow: t('tutor.journey.chapterEyebrow', { number: chapter.chapterNumber, count: chapter.topicCount }),
        title: chapter.title,
        ctaLabel,
        ctaIcon: ready ? 'play' : 'lock',
        progress: chapter.ingested ? chapter.mastery : null,
        badge: ready ? null : t('tutor.chapters.notReady'),
        disabled: !ready,
        onPress: ready
          ? () =>
              navigation.navigate('TutorTopicJourney', {
                chapterId: chapter.chapterId,
                chapterNumber: chapter.chapterNumber,
                chapterTitle: chapter.title,
                subjectName,
              })
          : undefined,
      };
    });
  }, [chapters, allowed, navigation, subjectName, t]);

  return (
    <View style={styles.root}>
      <ScreenHeader title={subjectName} subtitle={t('tutor.title')} onBack={() => navigation.goBack()} />
      <ScreenContainer>
        {loading ? (
          <ActivityIndicator color={colors.primary} style={styles.loading} />
        ) : error ? (
          <ErrorNotice message={error} />
        ) : nodes.length === 0 ? (
          <ErrorNotice message={t('tutor.chapters.empty')} />
        ) : (
          <JourneyPath nodes={nodes} accent={TUTOR_ACCENT} />
        )}
      </ScreenContainer>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  loading: { marginTop: spacing.xxl },
});
