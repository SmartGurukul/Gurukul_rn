import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text } from 'react-native';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';

import type { TutorProjectileScene } from '../../../api/types';
import { colors, radius, spacing } from '../../../theme/colors';
import { fonts } from '../../../theme/typography';

/**
 * A real projectile-motion animation for the AI Tutor: the ball launches at the given speed and angle,
 * actually arcs along the parabola its physics produces, drops a fading trail, and the computed range
 * and max height are drawn on. It loops so the student can watch it a few times; reduce-motion shows
 * the full arc at rest. Parameters only shape the curve — it is always scaled to fit the card.
 */
const ACircle = Animated.createAnimatedComponent(Circle);
const APath = Animated.createAnimatedComponent(Path);

const VB_W = 100;
const VB_H = 70;
const ORIGIN_X = 11;
const GROUND_Y = 60;
const N = 48;
const G_DEFAULT = 9.8;

interface Props {
  scene: TutorProjectileScene;
  title?: string;
  caption?: string;
}

export function ProjectileScene({ scene, title, caption }: Props) {
  const [reduceMotion, setReduceMotion] = useState(false);
  const [t] = useState(() => new Animated.Value(0));
  const [fade] = useState(() => new Animated.Value(0));

  const speed = clamp(scene.speed ?? 20, 1, 100);
  const angleDeg = clamp(scene.angleDeg ?? 45, 5, 85);
  const g = clamp(scene.gravity ?? G_DEFAULT, 1, 30);
  const showLabels = scene.labels !== false;

  const model = useMemo(() => buildModel(speed, angleDeg, g), [speed, angleDeg, g]);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then((on) => active && setReduceMotion(on)).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 260, useNativeDriver: true }).start();
  }, [fade]);

  useEffect(() => {
    if (reduceMotion) { t.setValue(1); return; }
    t.setValue(0);
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(t, { toValue: 1, duration: 2200, easing: Easing.linear, useNativeDriver: false }),
      Animated.delay(650),
      Animated.timing(t, { toValue: 0, duration: 0, useNativeDriver: false }),
      Animated.delay(250),
    ]));
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, t, model]);

  const inputRange = model.times; // 0..1 across flight
  const ballCx = t.interpolate({ inputRange, outputRange: model.xs });
  const ballCy = t.interpolate({ inputRange, outputRange: model.ys });
  const drawOffset = t.interpolate({ inputRange: [0, 1], outputRange: [model.length, 0] });
  const apex = model.apex;

  return (
    <Animated.View style={[styles.card, { opacity: fade }]} accessibilityLabel={a11y(title, caption, speed, angleDeg, model)}>
      {title ? <Text style={styles.title}>{title}</Text> : null}
      <Svg viewBox={`0 0 ${VB_W} ${VB_H}`} style={styles.svg}>
        <Defs>
          <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors.primary} stopOpacity="0.1" />
            <Stop offset="1" stopColor={colors.primary} stopOpacity="0" />
          </LinearGradient>
        </Defs>
        {/* sky + ground */}
        <Path d={`M 0 0 H ${VB_W} V ${GROUND_Y} H 0 Z`} fill="url(#sky)" />
        <Line x1="0" y1={GROUND_Y} x2={VB_W} y2={GROUND_Y} stroke={colors.border} strokeWidth={0.8} />
        {/* axes */}
        <Line x1={ORIGIN_X} y1={GROUND_Y} x2={ORIGIN_X} y2={6} stroke={colors.border} strokeWidth={0.6} strokeDasharray="1.5 1.5" />

        {/* full faint trajectory */}
        <Path d={model.path} fill="none" stroke={colors.textSecondary} strokeWidth={0.7} strokeDasharray="1.6 1.6" opacity={0.5} />
        {/* bright drawn-on trail following the ball */}
        <APath d={model.path} fill="none" stroke={colors.primary} strokeWidth={1.4} strokeLinecap="round"
          strokeDasharray={`${model.length}`} strokeDashoffset={reduceMotion ? 0 : drawOffset} />

        {/* apex (max height) marker */}
        {showLabels ? (
          <G>
            <Line x1={apex.x} y1={apex.y} x2={apex.x} y2={GROUND_Y} stroke={colors.success} strokeWidth={0.5} strokeDasharray="1 1" opacity={0.6} />
            <SvgText x={apex.x + 1.5} y={apex.y - 1.5} fontSize={3.1} fill={colors.textSecondary}>{`H = ${fmt(model.maxHeight)} m`}</SvgText>
          </G>
        ) : null}

        {/* launch velocity vector */}
        <Line x1={ORIGIN_X} y1={GROUND_Y} x2={ORIGIN_X + 10 * Math.cos(model.angleRad)} y2={GROUND_Y - 10 * Math.sin(model.angleRad)}
          stroke={colors.primary} strokeWidth={1} />
        <SvgText x={ORIGIN_X + 11 * Math.cos(model.angleRad)} y={GROUND_Y - 10 * Math.sin(model.angleRad) - 1} fontSize={3.2} fill={colors.primary} fontWeight="600">
          {`${fmt(speed)} m/s`}
        </SvgText>
        <SvgText x={ORIGIN_X + 4} y={GROUND_Y - 1.5} fontSize={3} fill={colors.textSecondary}>{`${Math.round(angleDeg)}°`}</SvgText>

        {/* range bracket */}
        {showLabels ? (
          <SvgText x={(ORIGIN_X + model.landX) / 2} y={GROUND_Y + 5} fontSize={3.2} fill={colors.textPrimary} textAnchor="middle" fontWeight="600">
            {`Range = ${fmt(model.range)} m`}
          </SvgText>
        ) : null}

        {/* the ball */}
        <ACircle cx={reduceMotion ? apex.x : ballCx} cy={reduceMotion ? apex.y : ballCy} r={2.4} fill={colors.primary} stroke={colors.white} strokeWidth={0.6} />
      </Svg>
      {caption ? <Text style={styles.caption}>{caption}</Text> : null}
    </Animated.View>
  );
}

interface Model {
  path: string;
  times: number[];
  xs: number[];
  ys: number[];
  length: number;
  apex: { x: number; y: number };
  maxHeight: number;
  range: number;
  landX: number;
  angleRad: number;
}

/** Build the parabola in physics units, then scale it to fit the drawing box. */
function buildModel(speed: number, angleDeg: number, g: number): Model {
  const a = (angleDeg * Math.PI) / 180;
  const vx = speed * Math.cos(a);
  const vy = speed * Math.sin(a);
  const flight = (2 * vy) / g || 1;
  const rangeM = vx * flight;
  const heightM = (vy * vy) / (2 * g);

  // Scale so the arc fills the box without distorting x vs y.
  const usableW = VB_W - ORIGIN_X - 6;
  const usableH = GROUND_Y - 8;
  const scale = Math.min(usableW / (rangeM || 1), usableH / (heightM || 1));

  const times: number[] = [];
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i <= N; i += 1) {
    const ti = (flight * i) / N;
    const xp = vx * ti;
    const yp = vy * ti - 0.5 * g * ti * ti;
    times.push(i / N);
    xs.push(ORIGIN_X + xp * scale);
    ys.push(GROUND_Y - Math.max(0, yp) * scale);
  }
  let d = `M ${xs[0].toFixed(2)} ${ys[0].toFixed(2)}`;
  let length = 0;
  for (let i = 1; i <= N; i += 1) {
    d += ` L ${xs[i].toFixed(2)} ${ys[i].toFixed(2)}`;
    length += Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]);
  }
  const apexX = ORIGIN_X + (rangeM / 2) * scale;
  const apexY = GROUND_Y - heightM * scale;
  return {
    path: d, times, xs, ys, length: length + 1,
    apex: { x: apexX, y: apexY }, maxHeight: heightM, range: rangeM,
    landX: xs[N], angleRad: a,
  };
}

function clamp(n: number, lo: number, hi: number): number {
  if (typeof n !== 'number' || !Number.isFinite(n)) return lo;
  return Math.max(lo, Math.min(hi, n));
}
function fmt(n: number): string {
  return n >= 100 ? String(Math.round(n)) : n.toFixed(1);
}
function a11y(title: string | undefined, caption: string | undefined, speed: number, angle: number, m: Model): string {
  return [title, `Projectile launched at ${fmt(speed)} metres per second, ${Math.round(angle)} degrees. Range ${fmt(m.range)} metres, maximum height ${fmt(m.maxHeight)} metres.`, caption]
    .filter(Boolean).join(' ');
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
