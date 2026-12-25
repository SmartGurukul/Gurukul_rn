import { FontAwesome5 } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import * as Speech from 'expo-speech';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { getErrorMessage } from '../../api/errorMessage';
import { getMyTutorCompanion, saveMyTutorCompanion } from '../../api/tutor';
import type { TutorCompanionLook, TutorCompanionPersonality } from '../../api/types';
import { ErrorNotice } from '../../components/ErrorNotice';
import { ScreenContainer } from '../../components/ScreenContainer';
import { ScreenHeader } from '../../components/ScreenHeader';
import { COMPANION_PALETTES } from '../../components/TutorCompanion';
import { TutorAvatar } from '../../components/tutor/TutorAvatar';
import { DEFAULT_CHARACTER, TUTOR_CHARACTERS } from '../../components/tutor/characters';
import { useSchoolId } from '../../context/SchoolContext';
import { useToast } from '../../context/ToastContext';
import { colors, radius, spacing, tints } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import type { PrincipalStackParamList } from '../../types/principal';
import {
  listTutorVoices,
  readTutorVoice,
  writeTutorVoice,
  TUTOR_VOICE_SUPPORTED,
  type TutorVoice,
} from '../../utils/tutorVoice';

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
  const [character, setCharacter] = useState<string>(DEFAULT_CHARACTER);
  const [loading, setLoading] = useState(!first);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Voice is a device-local choice over the phone's installed voices (see utils/tutorVoice).
  const [voices, setVoices] = useState<TutorVoice[]>([]);
  const [voiceId, setVoiceId] = useState<string | null>(null);

  useEffect(() => {
    if (!TUTOR_VOICE_SUPPORTED) return;
    let active = true;
    void (async () => {
      const [list, saved] = await Promise.all([listTutorVoices(), readTutorVoice()]);
      if (!active) return;
      setVoices(list);
      setVoiceId(saved?.identifier ?? null);
    })();
    return () => {
      active = false;
    };
  }, []);

  const pickVoice = (voice: TutorVoice | null) => {
    setVoiceId(voice?.identifier ?? null);
    writeTutorVoice(voice);
    try {
      Speech.stop();
      if (voice) Speech.speak(t('tutor.setup.voiceSample'), { voice: voice.identifier, language: voice.language, rate: 0.95 });
    } catch {
      /* preview is best-effort */
    }
  };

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
        setCharacter(home.companion.character ?? DEFAULT_CHARACTER);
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
      await saveMyTutorCompanion(schoolId, { name: trimmed, look, personality, character });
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
              <TutorAvatar state="celebrate" size={160} look={look} character={character} />
              <Text style={styles.preview}>{trimmed || t('tutor.home.unnamed')}</Text>
            </View>

            <Text style={styles.label}>{t('tutor.setup.character')}</Text>
            <View style={styles.characters}>
              {TUTOR_CHARACTERS.map((c) => (
                <Pressable
                  key={c.key}
                  onPress={() => setCharacter(c.key)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: character === c.key }}
                  accessibilityLabel={c.name}
                  testID={`tutor-setup-character-${c.key}`}
                  style={[styles.characterTile, character === c.key && styles.characterTileOn]}
                >
                  <TutorAvatar state="idle" size={54} look={look} character={c.key} />
                  <Text style={[styles.characterName, character === c.key && styles.characterNameOn]} numberOfLines={1}>
                    {c.name}
                  </Text>
                </Pressable>
              ))}
            </View>

            {character === 'CLASSIC' ? (
              <>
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
              </>
            ) : null}

            {TUTOR_VOICE_SUPPORTED && voices.length > 0 ? (
              <>
                <Text style={styles.label}>{t('tutor.setup.voice')}</Text>
                <Text style={styles.voiceHint}>{t('tutor.setup.voiceHint')}</Text>
                <View style={styles.voiceList}>
                  <Pressable
                    onPress={() => pickVoice(null)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: voiceId === null }}
                    testID="tutor-setup-voice-default"
                    style={[styles.voiceRow, voiceId === null && styles.voiceRowOn]}
                  >
                    <Text style={styles.voiceName}>{t('tutor.setup.voiceDefault')}</Text>
                    {voiceId === null ? <FontAwesome5 name="check" size={13} color={colors.primary} /> : null}
                  </Pressable>
                  {voices.map((v) => (
                    <Pressable
                      key={v.identifier}
                      onPress={() => pickVoice(v)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: voiceId === v.identifier }}
                      testID={`tutor-setup-voice-${v.identifier}`}
                      style={[styles.voiceRow, voiceId === v.identifier && styles.voiceRowOn]}
                    >
                      <View style={styles.voiceTextWrap}>
                        <Text style={styles.voiceName} numberOfLines={1}>
                          {v.name}
                        </Text>
                        <Text style={styles.voiceLang}>{v.language}</Text>
                      </View>
                      {voiceId === v.identifier ? (
                        <FontAwesome5 name="check" size={13} color={colors.primary} />
                      ) : (
                        <FontAwesome5 name="play" size={11} color={colors.textMuted} />
                      )}
                    </Pressable>
                  ))}
                </View>
              </>
            ) : null}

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
  characters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  characterTile: {
    alignItems: 'center',
    width: 78,
    paddingVertical: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: 'transparent',
    backgroundColor: colors.surface,
  },
  characterTileOn: { borderColor: colors.primary, backgroundColor: tints.violet.bg },
  characterName: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.textSecondary, marginTop: spacing.xs },
  characterNameOn: { color: colors.primary },
  voiceHint: { fontFamily: fonts.body, fontSize: 13, color: colors.textMuted, marginTop: -spacing.xs, marginBottom: spacing.sm },
  voiceList: { gap: spacing.xs },
  voiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: 'transparent',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  voiceRowOn: { borderColor: colors.primary, backgroundColor: tints.violet.bg },
  voiceTextWrap: { flex: 1, marginRight: spacing.sm },
  voiceName: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.textPrimary },
  voiceLang: { fontFamily: fonts.body, fontSize: 12, color: colors.textMuted, marginTop: 1 },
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
