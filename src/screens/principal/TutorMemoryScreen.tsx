import { FontAwesome5 } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { getErrorMessage } from '../../api/errorMessage';
import { clearMyTutorMemory, getMyTutorCompanion } from '../../api/tutor';
import type { TutorCompanionHome } from '../../api/types';
import { ErrorNotice } from '../../components/ErrorNotice';
import { ScreenContainer } from '../../components/ScreenContainer';
import { ScreenHeader } from '../../components/ScreenHeader';
import { TutorAvatar } from '../../components/tutor/TutorAvatar';
import { useSchoolId } from '../../context/SchoolContext';
import { useToast } from '../../context/ToastContext';
import { colors, radius, spacing, tints } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import type { PrincipalStackParamList } from '../../types/principal';

type Props = NativeStackScreenProps<PrincipalStackParamList, 'TutorMemory'>;

/**
 * What the companion remembers (workspace specs/ai-tutor-companion): the rolling profile the tutor
 * rewrites after every session, shown to the student in full, with a way to clear it. Mastery and
 * past sessions are the student's progress and stay.
 */
export function TutorMemoryScreen({ navigation }: Props) {
  const { t, i18n } = useTranslation();
  const schoolId = useSchoolId();
  const { showToast } = useToast();
  const [home, setHome] = useState<TutorCompanionHome | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setHome(await getMyTutorCompanion(schoolId));
    } catch (e) {
      setError(getErrorMessage(e));
    }
  }, [schoolId]);

  useEffect(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load]);

  const name = home?.companion?.name ?? t('tutor.home.unnamed');
  const memory = home?.memory ?? null;

  const confirmClear = () => {
    Alert.alert(t('tutor.memory.clearTitle'), t('tutor.memory.clearMessage', { name }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('tutor.memory.clearConfirm'),
        style: 'destructive',
        onPress: async () => {
          setClearing(true);
          try {
            await clearMyTutorMemory(schoolId);
            showToast(t('tutor.memory.cleared'), 'success');
            await load();
          } catch (e) {
            setError(getErrorMessage(e));
          } finally {
            setClearing(false);
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.root}>
      <ScreenHeader title={t('tutor.memory.title', { name })} onBack={() => navigation.goBack()} />
      <ScreenContainer>
        {loading ? (
          <ActivityIndicator color={colors.primary} style={styles.loading} />
        ) : error ? (
          <ErrorNotice message={error} />
        ) : (
          <>
            <View style={styles.hero}>
              <TutorAvatar state={memory ? 'idle' : 'thinking'} size={96} look={home?.companion?.look ?? 'VIOLET'} character={home?.companion?.character} />
              <Text style={styles.heroText}>{t('tutor.memory.intro', { name })}</Text>
            </View>
            {memory ? (
              <>
                <View style={styles.card} testID="tutor-memory-card">
                  <Text style={styles.cardText}>{memory.summary}</Text>
                  <Text style={styles.cardMeta}>
                    {t('tutor.memory.meta', {
                      count: memory.sessionsCovered,
                      date: new Date(memory.updatedAt).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' }),
                    })}
                  </Text>
                </View>
                <Text style={styles.note}>{t('tutor.memory.note')}</Text>
                <Pressable
                  style={[styles.clearButton, clearing && styles.disabled]}
                  onPress={confirmClear}
                  disabled={clearing}
                  accessibilityRole="button"
                  testID="tutor-memory-clear"
                >
                  {clearing ? <ActivityIndicator color={colors.error} /> : <FontAwesome5 name="trash-alt" size={14} color={colors.error} />}
                  <Text style={styles.clearText}>{t('tutor.memory.clear')}</Text>
                </Pressable>
              </>
            ) : (
              <View style={[styles.card, { backgroundColor: tints.violet.bg }]} testID="tutor-memory-empty">
                <Text style={styles.emptyText}>{t('tutor.memory.empty', { name })}</Text>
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
  hero: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.lg },
  heroText: { flex: 1, fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.textSecondary },
  card: { backgroundColor: colors.surface, borderRadius: radius.xxl, padding: spacing.lg, gap: spacing.sm },
  cardText: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24, color: colors.textPrimary },
  cardMeta: { fontFamily: fonts.body, fontSize: 12, color: colors.textMuted },
  emptyText: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: tints.violet.fg, textAlign: 'center' },
  note: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.textMuted, marginTop: spacing.md },
  clearButton: {
    marginTop: spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.error,
    paddingVertical: spacing.md,
  },
  clearText: { fontFamily: fonts.headingMedium, fontSize: 15, color: colors.error },
  disabled: { opacity: 0.5 },
});
