import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, Text } from 'react-native';
import Svg, { Circle, Defs, G, Line, Marker, Path, Rect, Text as SvgText } from 'react-native-svg';

import type { TutorVisual, TutorVisualNode } from '../../api/types';
import { colors, radius, spacing } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import { edgeId, stepCount, visibleAtStep } from '../../utils/tutorVisual';

/**
 * A small animated concept diagram played alongside a tutor reply
 * (docs/features/ai-tutor-concept-diagrams). Nodes and edges are revealed step by step while the line
 * is spoken (`playing`); with reduce-motion, or once narration ends, the whole diagram is shown.
 * Coordinates are the spec's 0-100 space, drawn into a 100x70 viewBox so the card is landscape.
 */
interface Props {
  visual: TutorVisual;
  /** True while the matching reply is being read aloud: drives the step-by-step reveal. */
  playing?: boolean;
}

const VB_W = 100;
const VB_H = 70;
const STEP_MS = 1100;

/** Map a node's 0-100 coordinates into the 100x70 drawing box. */
function center(node: TutorVisualNode): { cx: number; cy: number } {
  return { cx: node.x, cy: (node.y / 100) * VB_H };
}

/** Half-width / half-height of a node's shape, for sizing and edge trimming. */
function halfSize(node: TutorVisualNode): { hw: number; hh: number } {
  if (node.shape === 'circle') return { hw: 8, hh: 8 };
  const w = Math.max(16, Math.min(34, node.label.length * 2.4 + 8));
  return { hw: w / 2, hh: 6 };
}

export function ConceptDiagram({ visual, playing }: Props) {
  const [reduceMotion, setReduceMotion] = useState(false);
  const [step, setStep] = useState(0);
  const [fade] = useState(() => new Animated.Value(0));
  const steps = stepCount(visual);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((on) => active && setReduceMotion(on))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Card fades in once.
  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 260, useNativeDriver: true }).start();
  }, [fade]);

  // Animate the reveal only while the line is spoken; otherwise (or with reduce-motion) the derived
  // `displayStep` below shows the whole diagram at once, so the effect sets state only from its timer.
  const animating = !reduceMotion && !!playing && steps > 1;
  useEffect(() => {
    if (!animating) return;
    setStep(0);
    let s = 0;
    const timer = setInterval(() => {
      s += 1;
      setStep(s);
      if (s >= steps - 1) clearInterval(timer);
    }, STEP_MS);
    return () => clearInterval(timer);
  }, [animating, steps, visual]);

  const displayStep = animating ? step : steps - 1;
  const nodeById = new Map(visual.nodes.map((n) => [n.id, n]));
  const visible = visibleAtStep(visual, displayStep);

  return (
    <Animated.View style={[styles.card, { opacity: fade }]} accessibilityLabel={accessibilityText(visual)}>
      {visual.title ? <Text style={styles.title}>{visual.title}</Text> : null}
      <Svg viewBox={`0 0 ${VB_W} ${VB_H}`} style={styles.svg}>
        <Defs>
          <Marker id="arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
            <Path d="M0,0 L6,3 L0,6 Z" fill={colors.textSecondary} />
          </Marker>
        </Defs>

        {visual.edges.map((e) => {
          const a = nodeById.get(e.from);
          const b = nodeById.get(e.to);
          if (!a || !b || !visible.has(edgeId(e))) return null;
          const pa = center(a);
          const pb = center(b);
          // Trim the line to each node's edge so it doesn't run under the shape.
          const dx = pb.cx - pa.cx;
          const dy = pb.cy - pa.cy;
          const len = Math.hypot(dx, dy) || 1;
          const ha = halfSize(a);
          const hb = halfSize(b);
          const x1 = pa.cx + (dx / len) * (ha.hw + 1);
          const y1 = pa.cy + (dy / len) * (ha.hh + 1);
          const x2 = pb.cx - (dx / len) * (hb.hw + 3);
          const y2 = pb.cy - (dy / len) * (hb.hh + 3);
          return (
            <G key={edgeId(e)}>
              <Line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={colors.textSecondary}
                strokeWidth={0.8}
                markerEnd={e.arrow === false ? undefined : 'url(#arrow)'}
              />
              {e.label ? (
                <SvgText x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 1.5} fontSize={3.4} fill={colors.textSecondary} textAnchor="middle">
                  {e.label}
                </SvgText>
              ) : null}
            </G>
          );
        })}

        {visual.nodes.map((n) => {
          if (!visible.has(n.id)) return null;
          const { cx, cy } = center(n);
          const { hw, hh } = halfSize(n);
          const fill = n.emphasis ? colors.primary : colors.surface;
          const stroke = n.emphasis ? colors.primary : colors.border;
          const textFill = n.emphasis ? colors.white : colors.textPrimary;
          return (
            <G key={n.id}>
              {n.shape === 'circle' ? (
                <Circle cx={cx} cy={cy} r={hw} fill={fill} stroke={stroke} strokeWidth={0.8} />
              ) : (
                <Rect
                  x={cx - hw}
                  y={cy - hh}
                  width={hw * 2}
                  height={hh * 2}
                  rx={n.shape === 'pill' ? hh : 2}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={0.8}
                />
              )}
              <SvgText x={cx} y={cy + 1.2} fontSize={3.6} fontWeight="500" fill={textFill} textAnchor="middle">
                {n.label}
              </SvgText>
            </G>
          );
        })}
      </Svg>
      {visual.caption ? <Text style={styles.caption}>{visual.caption}</Text> : null}
    </Animated.View>
  );
}

function accessibilityText(visual: TutorVisual): string {
  return [visual.title, visual.caption, visual.nodes.map((n) => n.label).join(', ')].filter(Boolean).join('. ');
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
    marginBottom: spacing.sm,
  },
  title: { fontFamily: fonts.headingMedium, fontSize: 14, color: colors.textPrimary, marginBottom: spacing.xs },
  svg: { width: '100%', aspectRatio: VB_W / VB_H },
  caption: { fontFamily: fonts.body, fontSize: 12, color: colors.textSecondary, marginTop: spacing.xs },
});
