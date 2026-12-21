import { FontAwesome5 } from '@expo/vector-icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { StyleProp, ViewStyle } from 'react-native';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { setPublicBoard } from '../../api/auth';
import { getErrorMessage } from '../../api/errorMessage';
import type { Board } from '../../api/types';
import { isPublicSchool } from '../../config/publicSchool';
import { useToast } from '../../context/ToastContext';
import { colors, radius, spacing } from '../../theme/colors';
import { fonts } from '../../theme/typography';

const BOARDS: Board[] = ['CBSE', 'ICSE'];

interface Props {
  schoolId: string;
  /** The board the tutor's books follow, as the chapters response reports it. */
  board: Board;
  /** Called after the server accepted a new board; the screen reloads whatever that board changes. */
  onChanged: () => Promise<void>;
  style?: StyleProp<ViewStyle>;
}

/**
 * The AI Tutor's board chip (CBSE / ICSE). A school's student sees it as a plain label: the school
 * sets the board. An Open School student follows no school, so the chip opens a two-option sheet
 * that tells the server the pick, reloads through `onChanged` and toasts the result.
 */
export function TutorBoardChip({ schoolId, board, onChanged, style }: Props) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const isPublic = isPublicSchool(schoolId);
  const [menuOpen, setMenuOpen] = useState(false);
  const [changing, setChanging] = useState<Board | null>(null);

  const changeBoard = async (next: Board) => {
    if (changing) return;
    setChanging(next);
    try {
      await setPublicBoard(schoolId, next);
      setMenuOpen(false);
      // The chapter list is that board's books: reload it rather than guess.
      await onChanged();
      showToast(t('tutor.board.changed', { board: t(`tutor.board.${next}`) }), 'success');
    } catch (e) {
      showToast(getErrorMessage(e), 'error');
    } finally {
      setChanging(null);
    }
  };

  return (
    <>
      <Pressable
        style={[styles.chip, style]}
        onPress={() => setMenuOpen(true)}
        disabled={!isPublic}
        hitSlop={6}
        accessibilityRole={isPublic ? 'button' : 'text'}
        accessibilityLabel={t('tutor.board.label', { board: t(`tutor.board.${board}`) })}
        testID="tutor-board-chip"
      >
        <Text style={styles.chipText}>{t(`tutor.board.${board}`)}</Text>
        {isPublic && <FontAwesome5 name="chevron-down" size={10} color={colors.primary} />}
      </Pressable>

      {isPublic && (
        <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
          <Pressable style={styles.backdrop} onPress={() => !changing && setMenuOpen(false)}>
            <Pressable style={styles.sheet} onPress={() => {}} testID="tutor-board-sheet">
              <Text style={styles.sheetTitle}>{t('tutor.board.pickTitle')}</Text>
              <Text style={styles.sheetText}>{t('tutor.board.pickHint')}</Text>
              {BOARDS.map((option) => (
                <Pressable
                  key={option}
                  style={[styles.option, changing && styles.optionDisabled]}
                  disabled={!!changing}
                  onPress={() => changeBoard(option)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: option === board }}
                  testID={`tutor-board-option-${option}`}
                >
                  <View style={styles.optionText}>
                    <Text style={styles.optionTitle}>{t(`tutor.board.${option}`)}</Text>
                    <Text style={styles.optionHint}>{t(`tutor.board.${option}Hint`)}</Text>
                  </View>
                  {changing === option ? (
                    <ActivityIndicator color={colors.primary} />
                  ) : option === board ? (
                    <FontAwesome5 name="check" size={14} color={colors.primary} />
                  ) : null}
                </Pressable>
              ))}
              <Pressable style={styles.cancel} onPress={() => setMenuOpen(false)} disabled={!!changing}>
                <Text style={styles.cancelText}>{t('common.cancel')}</Text>
              </Pressable>
            </Pressable>
          </Pressable>
        </Modal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  chip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primaryLight,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
  },
  chipText: { fontFamily: fonts.bodySemibold, fontSize: 12, color: colors.primary },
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
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.md,
  },
  optionDisabled: { opacity: 0.5 },
  optionText: { flex: 1, gap: 2 },
  optionTitle: { fontFamily: fonts.headingMedium, fontSize: 15, color: colors.textPrimary },
  optionHint: { fontFamily: fonts.body, fontSize: 12, lineHeight: 16, color: colors.textMuted },
  cancel: { alignItems: 'center', paddingVertical: spacing.md },
  cancelText: { fontFamily: fonts.bodySemibold, fontSize: 15, color: colors.textSecondary },
});
