import { FontAwesome5 } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing } from '../theme/colors';
import { fonts } from '../theme/typography';
import { isTutorStarted, markTutorStarted } from '../utils/activation';

/**
 * First-login activation nudge on the student home. New students log in but often do nothing, so until
 * they have opened the AI Tutor once (on this device) we show a prominent card inviting them to ask
 * their first question. It re-checks on focus, so once they engage (via this card or the tutor tile,
 * which marks the flag) it disappears. "Later" hides it for this app session only.
 */
export function FirstLessonNudge({ studentId, onStart }: { studentId: string; onStart: () => void }) {
  const { t } = useTranslation();
  const [show, setShow] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      isTutorStarted(studentId).then((started) => {
        if (active) setShow(!started);
      });
      return () => {
        active = false;
      };
    }, [studentId]),
  );

  if (!show || dismissed) return null;

  const start = () => {
    markTutorStarted(studentId).catch(() => {});
    setShow(false);
    onStart();
  };

  return (
    <View style={styles.card} accessibilityRole="summary">
      <View style={styles.row}>
        <View style={styles.badge}>
          <FontAwesome5 name="robot" size={20} color={colors.white} />
        </View>
        <View style={styles.textCol}>
          <Text style={styles.title}>{t('activation.title')}</Text>
          <Text style={styles.body}>{t('activation.body')}</Text>
        </View>
      </View>
      <Pressable style={styles.cta} onPress={start} accessibilityRole="button" accessibilityLabel={t('activation.cta')}>
        <FontAwesome5 name="comment-dots" size={14} color={colors.primary} />
        <Text style={styles.ctaText}>{t('activation.cta')}</Text>
      </Pressable>
      <Pressable style={styles.later} onPress={() => setDismissed(true)} accessibilityRole="button">
        <Text style={styles.laterText}>{t('activation.later')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.primary,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  badge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.headingMedium, fontSize: 17, color: colors.white, marginBottom: 2 },
  body: { fontFamily: fonts.body, fontSize: 13, color: 'rgba(255,255,255,0.9)', lineHeight: 18 },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.white,
    borderRadius: radius.md,
    paddingVertical: spacing.sm,
  },
  ctaText: { fontFamily: fonts.headingMedium, fontSize: 15, color: colors.primary },
  later: { alignSelf: 'center', paddingVertical: 4 },
  laterText: { fontFamily: fonts.body, fontSize: 13, color: 'rgba(255,255,255,0.85)' },
});
