import { FontAwesome5 } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { getErrorMessage } from '../../api/errorMessage';
import { getMyTutorCompanion, saveMyTutorCompanion } from '../../api/tutor';
import type { TutorCompanionLook, TutorCompanionPersonality } from '../../api/types';
import { ErrorNotice } from '../../components/ErrorNotice';
import { ScreenContainer } from '../../components/ScreenContainer';
import { ScreenHeader } from '../../components/ScreenHeader';
import { COMPANION_PALETTES, TutorCompanion } from '../../components/TutorCompanion';
import { useSchoolId } from '../../context/SchoolContext';
import { useToast } from '../../context/ToastContext';
import { colors, radius, spacing, tints } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import type { PrincipalStackParamList } from '../../types/principal';

type Props = NativeStackScreenProps<PrincipalStackParamList, 'TutorCompanionSetup'>;

const LOOKS: TutorCompanionLook[] = ['VIOLET', 'TEAL', 'CORAL', 'SUNNY'];
const PERSONALITIES: TutorCompanionPersonality[] = ['CHEERFUL', 'CALM', 'FUNNY'];
const NAME_MAX = 24;
/** Name ideas; the student can type any name up to 24 characters. */
export const NAME_IDEAS = ['Pixel', 'Tara', 'Neo', 'Mitra', 'Arya', 'Bolt'];

/**
 * Hatch the companion (workspace specs/ai-tutor-companion): pick a look (the character previews it
 * live), give it a name, choose how it talks. The same screen renames an existing companion.
 */
export function TutorCompanionSetupScreen({ navigation, route }: Props) {
  const { t } = useTranslation();
  const schoolId = useSchoolId();
  const { showToast } = useToast();
  const first = route.params?.first ?? true;
  const [look, setLook] = useState<TutorCompanionLook>('VIOLET');
  const [name, setName] = useState('');
  const [personality, setPersonality] = useState<TutorCompanionPersonality>('CHEERFUL');
  const [loading, setLoading] = useState(!first);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Renaming: start from what is saved.
  useEffect(() => {
    if (first) return;
    let active = true;
    getMyTutorCompanion(schoolId)
      .then((home) => {
        if (!active || !home.companion) return;
        setLook(home.companion.look);
        setName(home.companion.name);
        setPersonality(home.companion.personality);
      })
      .catch((e) => active && setError(getErrorMessage(e)))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [first, schoolId]);

  const trimmed = name.trim();
  const canSave = trimmed.length > 0 && trimmed.length <= NAME_MAX && !saving;

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      await saveMyTutorCompanion(schoolId, { name: trimmed, look, personality });
      showToast(first ? t('tutor.setup.hatched', { name: trimmed }) : t('tutor.setup.saved'), 'success');
      navigation.goBack();
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.root}>
      <ScreenHeader title={first ? t('tutor.setup.titleFirst') : t('tutor.setup.titleEdit')} onBack={() => navigation.goBack()} />
      <ScreenContainer>
        {loading ? (
          <ActivityIndicator color={colors.primary} style={styles.loading} />
        ) : (
          <>
            <View style={[styles.stage, { backgroundColor: COMPANION_PALETTES[look].face }]}>
              <TutorCompanion state="celebrate" size={160} look={look} />
              <Text style={styles.preview}>{trimmed || t('tutor.home.unnamed')}</Text>
            </View>

            <Text style={styles.label}>{t('tutor.setup.look')}</Text>
            <View style={styles.swatches}>
              {LOOKS.map((option) => (
                <Pressable
                  key={option}
                  onPress={() => setLook(option)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: look === option }}
                  accessibilityLabel={t(`tutor.setup.looks.${option}`)}
                  testID={`tutor-setup-look-${option}`}
                  style={[styles.swatch, { backgroundColor: COMPANION_PALETTES[option].body }, look === option && styles.swatchOn]}
                >
                  {look === option ? <FontAwesome5 name="check" size={14} color={colors.white} /> : null}
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>{t('tutor.setup.name')}</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder={t('tutor.setup.namePlaceholder')}
              placeholderTextColor={colors.textMuted}
              maxLength={NAME_MAX}
              autoCapitalize="words"
              testID="tutor-setup-name"
            />
            <View style={styles.ideas}>
              {NAME_IDEAS.map((idea) => (
                <Pressable key={idea} style={styles.idea} onPress={() => setName(idea)} accessibilityRole="button" testID={`tutor-setup-idea-${idea}`}>
                  <Text style={styles.ideaText}>{idea}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>{t('tutor.setup.personality')}</Text>
            <View style={styles.cards}>
              {PERSONALITIES.map((option) => (
                <Pressable
                  key={option}
                  onPress={() => setPersonality(option)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: personality === option }}
                  testID={`tutor-setup-personality-${option}`}
                  style={[styles.card, personality === option && styles.cardOn]}
                >
                  <Text style={[styles.cardTitle, personality === option && styles.cardTitleOn]}>{t(`tutor.setup.personalities.${option}.title`)}</Text>
                  <Text style={styles.cardText}>{t(`tutor.setup.personalities.${option}.text`)}</Text>
                </Pressable>
              ))}
            </View>

            {error ? <ErrorNotice message={error} /> : null}
            <Pressable
              style={[styles.primaryButton, !canSave && styles.disabled]}
              onPress={() => void save()}
              disabled={!canSave}
              accessibilityRole="button"
              testID="tutor-setup-save"
            >
              {saving ? <ActivityIndicator color={colors.white} /> : <Text style={styles.primaryButtonText}>{first ? t('tutor.setup.hatch') : t('common.save')}</Text>}
            </Pressable>
          </>
        )}
      </ScreenContainer>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  loading: { marginTop: spacing.xxl },
  stage: { borderRadius: radius.xxl, paddingVertical: spacing.md, alignItems: 'center', marginBottom: spacing.lg },
  preview: { fontFamily: fonts.heading, fontSize: 22, color: colors.textPrimary, marginTop: spacing.xs },
  label: { fontFamily: fonts.headingMedium, fontSize: 15, color: colors.textPrimary, marginBottom: spacing.sm, marginTop: spacing.md },
  swatches: { flexDirection: 'row', gap: spacing.md },
  swatch: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: 'transparent' },
  swatchOn: { borderColor: colors.textPrimary },
  input: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontFamily: fonts.body,
    fontSize: 17,
    color: colors.textPrimary,
  },
  ideas: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  idea: { backgroundColor: tints.violet.bg, borderRadius: radius.pill, paddingVertical: 6, paddingHorizontal: spacing.md },
  ideaText: { fontFamily: fonts.bodySemibold, fontSize: 13, color: tints.violet.fg },
  cards: { gap: spacing.sm },
  card: { backgroundColor: colors.surface, borderRadius: radius.xxl, padding: spacing.md, borderWidth: 2, borderColor: 'transparent' },
  cardOn: { borderColor: colors.primary },
  cardTitle: { fontFamily: fonts.bodySemibold, fontSize: 15, color: colors.textPrimary },
  cardTitleOn: { color: colors.primary },
  cardText: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.textSecondary, marginTop: 2 },
  primaryButton: {
    marginTop: spacing.xl,
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: spacing.md + 2,
  },
  primaryButtonText: { fontFamily: fonts.headingMedium, fontSize: 17, color: colors.white },
  disabled: { opacity: 0.5 },
});
