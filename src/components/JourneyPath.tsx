import { FontAwesome5 } from '@expo/vector-icons';
import { useId } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, Path, Pattern, Rect } from 'react-native-svg';

import { useAppWidth } from '../hooks/useAppWidth';
import { colors, radius, spacing } from '../theme/colors';
import { fonts } from '../theme/typography';
import { connectorPath, stepSide } from '../utils/resources';

const THUMB = 110;
const RING = 3;
const CONNECTOR_H = 88;
const GRID = 28;

/** A node's place in the journey: the bright one to act on, ones done, ones ahead, ones still locked. */
export type JourneyTone = 'current' | 'done' | 'upcoming' | 'locked';

export interface JourneyNode {
  key: string;
  tone: JourneyTone;
  /** Big number on the round thumbnail (chapter / topic number); omit for an icon-only thumb. */
  number?: string | null;
  /** FontAwesome5 glyph on the thumbnail (e.g. the subject icon). */
  icon?: string;
  /** A poster image for the thumbnail; falls back to number + icon when absent. */
  poster?: string | null;
  eyebrow: string;
  title: string;
  ctaLabel: string;
  ctaIcon?: string;
  /** 0..1 mastery; draws a thin bar under the title when set. */
  progress?: number | null;
  /** A small pill by the eyebrow, e.g. "Not ready yet". */
  badge?: string | null;
  onPress?: () => void;
  disabled?: boolean;
}

/**
 * The shared "learning journey": nodes walk down the screen, thumbnails alternating left and right,
 * a dashed path between them, the current node bright and filled, ones ahead dimmed. Used by the
 * Resources hub (chapters, topics) and the AI Tutor (subjects' chapters, chapters' topics) so the
 * two read as the same surface. The caller passes an accent colour and already-shaped nodes.
 */
export function JourneyPath({ nodes, accent }: { nodes: JourneyNode[]; accent: { base: string; light: string } }) {
  const width = useAppWidth();
  const contentWidth = width - spacing.lg * 2;
  // Unique per instance so the grid <Pattern> id never collides when two journeys mount together.
  const gridId = `journey-grid-${useId().replace(/:/g, '')}`;

  const renderNode = (node: JourneyNode, index: number) => {
    const side = stepSide(index);
    const isCurrent = node.tone === 'current';
    const dim = node.tone === 'upcoming' || node.tone === 'locked';
    const pressable = !node.disabled && !!node.onPress;
    const percent = node.progress == null ? null : Math.round(Math.min(1, Math.max(0, node.progress)) * 100);

    const thumbnail = (
      <View style={[styles.thumb, { borderColor: isCurrent ? accent.base : colors.border }, dim && styles.dimmed]}>
        {node.poster ? (
          <Image source={{ uri: node.poster }} style={styles.thumbImage} resizeMode="cover" />
        ) : (
          <View style={[styles.thumbPlaceholder, { backgroundColor: accent.light }]}>
            {node.tone === 'locked' ? (
              <FontAwesome5 name="lock" size={16} color={colors.textMuted} />
            ) : (
              <>
                {node.number ? <Text style={[styles.thumbNumber, { color: accent.base }]}>{node.number}</Text> : null}
                {node.icon ? <FontAwesome5 name={node.icon} size={14} color={accent.base} /> : null}
              </>
            )}
          </View>
        )}
      </View>
    );

    const textBlock = (
      <View style={[styles.textBlock, side === 'right' && styles.textBlockRight, dim && styles.dimmed]}>
        <View style={[styles.eyebrowRow, side === 'right' && styles.rowReverse]}>
          <Text style={styles.eyebrow}>{node.eyebrow}</Text>
          {node.badge ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{node.badge}</Text>
            </View>
          ) : null}
        </View>
        <Text style={[styles.title, side === 'right' && styles.titleRight]} numberOfLines={3}>
          {node.title}
        </Text>
        {percent !== null ? (
          <View style={[styles.masteryRow, side === 'right' && styles.rowReverse]}>
            <View style={styles.masteryTrack}>
              <View style={[styles.masteryFill, { width: `${percent}%`, backgroundColor: accent.base }]} />
            </View>
            <Text style={styles.masteryText}>{`${percent}%`}</Text>
          </View>
        ) : null}
        {/* Visual only: the whole step row (below) is the single press target, so the CTA is not its
            own button - that avoids two overlapping tap targets and a doubled screen-reader announce. */}
        <View
          style={[styles.cta, isCurrent ? { backgroundColor: accent.base, borderColor: accent.base } : { borderColor: accent.base }, !pressable && styles.ctaDim]}
        >
          {node.ctaIcon ? <FontAwesome5 name={node.ctaIcon} size={11} color={isCurrent ? colors.white : accent.base} /> : null}
          <Text style={[styles.ctaText, { color: isCurrent ? colors.white : accent.base }]}>{node.ctaLabel}</Text>
        </View>
      </View>
    );

    return (
      <View key={node.key}>
        <Pressable
          style={styles.step}
          onPress={node.onPress}
          disabled={!pressable}
          accessibilityRole="button"
          accessibilityLabel={`${node.title}. ${node.ctaLabel}`}
        >
          {side === 'left' ? (
            <>
              {thumbnail}
              {textBlock}
            </>
          ) : (
            <>
              {textBlock}
              {thumbnail}
            </>
          )}
        </Pressable>
        {index < nodes.length - 1 ? (
          <Svg width={contentWidth} height={CONNECTOR_H} style={styles.connector}>
            <Path
              d={connectorPath(contentWidth, CONNECTOR_H, side, THUMB)}
              stroke={colors.textMuted}
              strokeOpacity={0.55}
              strokeWidth={2}
              strokeDasharray="6 7"
              strokeLinecap="round"
              fill="none"
            />
          </Svg>
        ) : null}
      </View>
    );
  };

  return (
    <View style={styles.journey}>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" pointerEvents="none">
        <Defs>
          <Pattern id={gridId} width={GRID} height={GRID} patternUnits="userSpaceOnUse">
            <Path d={`M ${GRID} 0 L 0 0 0 ${GRID}`} fill="none" stroke={colors.border} strokeWidth={1} />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${gridId})`} opacity={0.45} />
      </Svg>
      {nodes.map(renderNode)}
    </View>
  );
}

const styles = StyleSheet.create({
  journey: { marginTop: spacing.lg, paddingVertical: spacing.md, overflow: 'hidden', borderRadius: radius.lg },
  step: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, minHeight: THUMB + spacing.md },
  connector: { marginVertical: 2 },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    borderWidth: RING,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  thumbImage: { width: '100%', height: '100%' },
  thumbPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  thumbNumber: { fontSize: 32, fontWeight: '800', lineHeight: 36 },
  dimmed: { opacity: 0.55 },
  textBlock: { flex: 1, alignItems: 'flex-start', gap: spacing.sm },
  textBlockRight: { alignItems: 'flex-end' },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowReverse: { flexDirection: 'row-reverse' },
  eyebrow: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1, textTransform: 'uppercase', color: colors.textMuted },
  badge: { backgroundColor: colors.surfaceMuted, borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 1 },
  badgeText: { fontSize: 10, fontWeight: '700', color: colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.6 },
  title: { fontSize: 23, lineHeight: 28, fontWeight: '800', color: colors.textPrimary, fontFamily: fonts.heading },
  titleRight: { textAlign: 'right' },
  masteryRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, alignSelf: 'stretch' },
  masteryTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.surfaceMuted, overflow: 'hidden' },
  masteryFill: { height: 6, borderRadius: 3 },
  masteryText: { fontSize: 12, fontWeight: '700', color: colors.textSecondary, width: 36, textAlign: 'right' },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
    borderWidth: 1.5,
  },
  ctaDim: { opacity: 0.6 },
  ctaText: { fontSize: 14, fontWeight: '700' },
});
