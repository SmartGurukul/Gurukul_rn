import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';

import type { TutorVisual, TutorVisualEdge, TutorVisualNode } from '../../api/types';
import { colors, radius, spacing } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import { edgeId, stepCount, visibleAtStep } from '../../utils/tutorVisual';
import { ProjectileScene } from './scenes/ProjectileScene';

/**
 * A lively animated concept diagram played alongside a tutor reply (docs/features/ai-tutor-concept-
 * diagrams). Driven by the tutor's `visual` spec, but genuinely in motion: nodes spring in, arrows
 * draw on with a pulse flowing along them, emphasis nodes breathe, and a `cycle` lays its nodes on a
 * ring so the flow travels around the loop. Parts reveal step by step while the line is spoken
 * (`playing`); reduce-motion holds everything still.
 */
const AG = Animated.createAnimatedComponent(G);
const ACircle = Animated.createAnimatedComponent(Circle);
const APath = Animated.createAnimatedComponent(Path);

const VB_W = 100;
const VB_H = 70;
const STEP_MS = 1200;

interface Pos { cx: number; cy: number }

function halfSize(node: TutorVisualNode): { hw: number; hh: number } {
  if (node.shape === 'circle') return { hw: 8.5, hh: 8.5 };
  const w = Math.max(16, Math.min(34, node.label.length * 2.4 + 8));
  return { hw: w / 2, hh: 6.5 };
}

/** Node positions: a `cycle` is laid on a ring (so the flow circles it); others use the spec's 0-100 coords. */
function layout(visual: TutorVisual): Map<string, Pos> {
  const map = new Map<string, Pos>();
  if (visual.kind === 'cycle' && visual.nodes.length >= 3) {
    const cx = 50;
    const cy = VB_H / 2;
    const r = 24;
    const n = visual.nodes.length;
    visual.nodes.forEach((node, i) => {
      const a = (-Math.PI / 2) + (i * 2 * Math.PI) / n;
      map.set(node.id, { cx: cx + r * Math.cos(a) * 1.5, cy: cy + r * Math.sin(a) });
    });
    return map;
  }
  visual.nodes.forEach((node) => map.set(node.id, { cx: node.x, cy: (node.y / 100) * VB_H }));
  return map;
}

/** One edge: draws on, then a bright pulse keeps flowing from source to target. */
function AnimatedEdge({ a, b, edge, still }: { a: Pos; b: Pos; edge: TutorVisualEdge; still: boolean }) {
  const [draw] = useState(() => new Animated.Value(still ? 1 : 0));
  const [flow] = useState(() => new Animated.Value(0));
  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const x1 = a.cx + ux * 10;
  const y1 = a.cy + uy * 7;
  const x2 = b.cx - ux * 11;
  const y2 = b.cy - uy * 7;
  const d = `M ${x1} ${y1} L ${x2} ${y2}`;

  useEffect(() => {
    if (still) return;
    const drawIn = Animated.timing(draw, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    const loop = Animated.loop(Animated.timing(flow, { toValue: 1, duration: 1500, easing: Easing.linear, useNativeDriver: false }));
    drawIn.start(() => loop.start());
    return () => {
      drawIn.stop();
      loop.stop();
    };
  }, [still, draw, flow]);

  const dash = len + 2;
  const dashOffset = draw.interpolate({ inputRange: [0, 1], outputRange: [dash, 0] });
  const arrowOpacity = draw.interpolate({ inputRange: [0, 0.85, 1], outputRange: [0, 0, 1] });
  const dotCx = flow.interpolate({ inputRange: [0, 1], outputRange: [x1, x2] });
  const dotCy = flow.interpolate({ inputRange: [0, 1], outputRange: [y1, y2] });
  const dotOpacity = flow.interpolate({ inputRange: [0, 0.12, 0.88, 1], outputRange: [0, 1, 1, 0] });
  const ang = Math.atan2(uy, ux);
  const ah = 3.2;

  return (
    <G>
      <APath d={d} stroke={colors.border} strokeWidth={1.1} fill="none" strokeLinecap="round"
        strokeDasharray={still ? undefined : `${dash}`} strokeDashoffset={still ? undefined : dashOffset} />
      {edge.arrow === false ? null : (
        <APath
          d={`M ${x2} ${y2} L ${x2 - ah * Math.cos(ang - 0.5)} ${y2 - ah * Math.sin(ang - 0.5)} L ${x2 - ah * Math.cos(ang + 0.5)} ${y2 - ah * Math.sin(ang + 0.5)} Z`}
          fill={colors.textSecondary}
          opacity={still ? 1 : arrowOpacity}
        />
      )}
      {still ? null : <ACircle cx={dotCx} cy={dotCy} r={1.7} fill={colors.primary} opacity={dotOpacity} />}
      {edge.label ? (
        <SvgText x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 1.6} fontSize={3.3} fill={colors.textSecondary} textAnchor="middle">
          {edge.label}
        </SvgText>
      ) : null}
    </G>
  );
}

/** One node: springs in on reveal; an emphasis node keeps a soft breathing glow. */
function AnimatedNode({ node, pos, still }: { node: TutorVisualNode; pos: Pos; still: boolean }) {
  const [pop] = useState(() => new Animated.Value(still ? 1 : 0));
  const [glow] = useState(() => new Animated.Value(0));
  const { hw, hh } = halfSize(node);
  const fill = node.emphasis ? colors.primary : colors.surface;
  const stroke = node.emphasis ? colors.primary : colors.border;
  const textFill = node.emphasis ? colors.white : colors.textPrimary;

  useEffect(() => {
    if (still) return;
    const spring = Animated.spring(pop, { toValue: 1, friction: 5, tension: 120, useNativeDriver: false });
    spring.start();
    let loop: Animated.CompositeAnimation | undefined;
    if (node.emphasis) {
      loop = Animated.loop(Animated.sequence([
        Animated.timing(glow, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: false }),
        Animated.timing(glow, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: false }),
      ]));
      loop.start();
    }
    return () => {
      spring.stop();
      loop?.stop();
    };
  }, [still, pop, glow, node.emphasis]);

  const scale = pop;
  const glowR = glow.interpolate({ inputRange: [0, 1], outputRange: [hw + 1.5, hw + 5] });
  const glowOpacity = glow.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] });

  return (
    <AG scale={scale} originX={pos.cx} originY={pos.cy}>
      {node.emphasis && !still ? (
        <ACircle cx={pos.cx} cy={pos.cy} r={glowR} fill={colors.primary} opacity={glowOpacity} />
      ) : null}
      {node.shape === 'circle' ? (
        <Circle cx={pos.cx} cy={pos.cy} r={hw} fill={fill} stroke={stroke} strokeWidth={1} />
      ) : (
        <Rect x={pos.cx - hw} y={pos.cy - hh} width={hw * 2} height={hh * 2} rx={node.shape === 'pill' ? hh : 2.5} fill={fill} stroke={stroke} strokeWidth={1} />
      )}
      <SvgText x={pos.cx} y={pos.cy + 1.2} fontSize={3.6} fontWeight="600" fill={textFill} textAnchor="middle">
        {node.label}
      </SvgText>
    </AG>
  );
}

interface Props {
  visual: TutorVisual;
  playing?: boolean;
}

export function ConceptDiagram({ visual, playing }: Props) {
  // A purpose-built animated scene (physics motion, etc.) plays instead of the node diagram.
  if (visual.scene?.kind === 'projectile') {
    return <ProjectileScene scene={visual.scene} title={visual.title} caption={visual.caption} />;
  }
  return <NodeDiagram visual={visual} playing={playing} />;
}

function NodeDiagram({ visual, playing }: Props) {
  const [reduceMotion, setReduceMotion] = useState(false);
  const [step, setStep] = useState(0);
  const [fade] = useState(() => new Animated.Value(0));
  const steps = stepCount(visual);
  const pos = useMemo(() => layout(visual), [visual]);
  const nodeById = useMemo(() => new Map(visual.nodes.map((n) => [n.id, n])), [visual]);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then((on) => active && setReduceMotion(on)).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 260, useNativeDriver: true }).start();
  }, [fade]);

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
  const visible = visibleAtStep(visual, displayStep);

  return (
    <Animated.View style={[styles.card, { opacity: fade }]} accessibilityLabel={accessibilityText(visual)}>
      {visual.title ? <Text style={styles.title}>{visual.title}</Text> : null}
      <Svg viewBox={`0 0 ${VB_W} ${VB_H}`} style={styles.svg}>
        <Defs>
          <LinearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors.primary} stopOpacity="0.06" />
            <Stop offset="1" stopColor={colors.primary} stopOpacity="0" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width={VB_W} height={VB_H} rx="3" fill="url(#bg)" />
        {visual.edges.map((e) => {
          const a = pos.get(e.from);
          const b = pos.get(e.to);
          if (!a || !b || !nodeById.has(e.from) || !nodeById.has(e.to) || !visible.has(edgeId(e))) return null;
          return <AnimatedEdge key={edgeId(e)} a={a} b={b} edge={e} still={reduceMotion} />;
        })}
        {visual.nodes.map((n) => {
          const p = pos.get(n.id);
          if (!p || !visible.has(n.id)) return null;
          return <AnimatedNode key={n.id} node={n} pos={p} still={reduceMotion} />;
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
