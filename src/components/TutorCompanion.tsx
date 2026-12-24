import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Rect } from 'react-native-svg';

import { colors } from '../theme/colors';

/**
 * The tutor's state, which the session screen maps onto the character:
 * - idle: waiting, gentle bob + the odd blink
 * - listening: the student is speaking; a soft pulsing ring
 * - thinking: a reply or diagnostic is in flight; three dots bounce, eyes look up
 * - speaking: the tutor is reading a reply aloud; the mouth moves
 * - celebrate: a session closed or a win; a happy bounce + sparkles
 */
export type CompanionState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'celebrate';

/** Respect the OS "reduce motion" setting: hold the character still rather than loop. */
function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((on) => active && setReduce(on))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (on) => setReduce(on));
    return () => {
      active = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

/** The character's palettes (specs/ai-tutor-companion): the student picks one when hatching. */
export type CompanionLook = 'VIOLET' | 'TEAL' | 'CORAL' | 'SUNNY';

interface Palette {
  body: string;
  deep: string;
  face: string;
}

export const COMPANION_PALETTES: Record<CompanionLook, Palette> = {
  VIOLET: { body: colors.primary, deep: '#4C1D95', face: '#F5F3FF' },
  TEAL: { body: '#0D9488', deep: '#134E4A', face: '#F0FDFA' },
  CORAL: { body: '#F26B5B', deep: '#7F1D1D', face: '#FFF5F2' },
  SUNNY: { body: '#F5A524', deep: '#78350F', face: '#FFFBEB' },
};

/**
 * A code-drawn robot companion (react-native-svg) with five animated states, driven only by the
 * `state` prop. Kept self-contained and behind a small prop API so the SVG can later be swapped for
 * a Lottie/Rive asset without touching the session screen.
 */
/** One bouncing "thinking" dot. Module-scoped so it isn't recreated on every render. */
function Dot({ v, x, size, color }: { v: Animated.Value; x: number; size: number; color: string }) {
  return (
    <Animated.View
      style={[
        styles.dot,
        {
          backgroundColor: color,
          width: size * 0.06,
          height: size * 0.06,
          borderRadius: size * 0.03,
          left: x,
          top: size * 0.06,
          opacity: v,
          transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [size * 0.03, -size * 0.02] }) }],
        },
      ]}
    />
  );
}

export function TutorCompanion({ state, size = 160, look = 'VIOLET' }: { state: CompanionState; size?: number; look?: CompanionLook }) {
  const { t } = useTranslation();
  const reduceMotion = useReduceMotion();
  const { body: VIOLET, deep: VIOLET_DEEP, face: FACE } = COMPANION_PALETTES[look] ?? COMPANION_PALETTES.VIOLET;

  const bob = useRef(new Animated.Value(0)).current; // idle/speaking float
  const bounce = useRef(new Animated.Value(0)).current; // celebrate hop
  const ring = useRef(new Animated.Value(0)).current; // listening pulse
  const mouth = useRef(new Animated.Value(0.35)).current; // speaking mouth open
  const blink = useRef(new Animated.Value(1)).current; // eye scaleY
  const eyeLift = useRef(new Animated.Value(0)).current; // eyes look up when thinking
  const dot0 = useRef(new Animated.Value(0)).current;
  const dot1 = useRef(new Animated.Value(0)).current;
  const dot2 = useRef(new Animated.Value(0)).current;
  const sparkle = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loops: Animated.CompositeAnimation[] = [];
    const run = (a: Animated.CompositeAnimation) => {
      loops.push(a);
      a.start();
    };

    // Resting values for every driver; each branch overrides only what it animates.
    Animated.timing(ring, { toValue: 0, duration: 150, useNativeDriver: true }).start();
    Animated.timing(eyeLift, { toValue: state === 'thinking' ? 1 : 0, duration: 200, useNativeDriver: true }).start();
    Animated.timing(mouth, { toValue: 0.35, duration: 150, useNativeDriver: false }).start();

    if (reduceMotion) {
      bob.setValue(0);
      bounce.setValue(0);
      return () => loops.forEach((l) => l.stop());
    }

    if (state === 'idle' || state === 'speaking') {
      run(
        Animated.loop(
          Animated.sequence([
            Animated.timing(bob, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(bob, { toValue: 0, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          ]),
        ),
      );
    }
    if (state === 'idle') {
      run(
        Animated.loop(
          Animated.sequence([
            Animated.delay(2600),
            Animated.timing(blink, { toValue: 0.1, duration: 90, useNativeDriver: true }),
            Animated.timing(blink, { toValue: 1, duration: 90, useNativeDriver: true }),
          ]),
        ),
      );
    }
    if (state === 'listening') {
      run(
        Animated.loop(
          Animated.sequence([
            Animated.timing(ring, { toValue: 1, duration: 1100, easing: Easing.out(Easing.ease), useNativeDriver: true }),
            Animated.timing(ring, { toValue: 0, duration: 0, useNativeDriver: true }),
          ]),
        ),
      );
    }
    if (state === 'thinking') {
      const dotLoop = (v: Animated.Value, delay: number) =>
        Animated.loop(
          Animated.sequence([
            Animated.delay(delay),
            Animated.timing(v, { toValue: 1, duration: 300, easing: Easing.out(Easing.quad), useNativeDriver: true }),
            Animated.timing(v, { toValue: 0, duration: 300, easing: Easing.in(Easing.quad), useNativeDriver: true }),
            Animated.delay(600 - delay),
          ]),
        );
      run(dotLoop(dot0, 0));
      run(dotLoop(dot1, 200));
      run(dotLoop(dot2, 400));
    }
    if (state === 'speaking') {
      run(
        Animated.loop(
          Animated.sequence([
            Animated.timing(mouth, { toValue: 0.95, duration: 180, useNativeDriver: false }),
            Animated.timing(mouth, { toValue: 0.3, duration: 180, useNativeDriver: false }),
          ]),
        ),
      );
    }
    if (state === 'celebrate') {
      run(
        Animated.loop(
          Animated.sequence([
            Animated.timing(bounce, { toValue: 1, duration: 320, easing: Easing.out(Easing.quad), useNativeDriver: true }),
            Animated.timing(bounce, { toValue: 0, duration: 320, easing: Easing.in(Easing.quad), useNativeDriver: true }),
          ]),
          { iterations: 4 },
        ),
      );
      run(
        Animated.loop(
          Animated.sequence([
            Animated.timing(sparkle, { toValue: 1, duration: 500, useNativeDriver: true }),
            Animated.timing(sparkle, { toValue: 0, duration: 500, useNativeDriver: true }),
          ]),
          { iterations: 4 },
        ),
      );
    }

    return () => loops.forEach((l) => l.stop());
  }, [state, reduceMotion, bob, bounce, ring, mouth, blink, eyeLift, dot0, dot1, dot2, sparkle]);

  const floatY = bob.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.045] });
  const hopY = bounce.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.1] });
  const ringScale = ring.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1.35] });
  const ringOpacity = ring.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 0.5, 0] });
  const eyeShiftY = eyeLift.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.02] });

  // Geometry, all relative to `size`.
  const headX = size * 0.22;
  const headY = size * 0.2;
  const headW = size * 0.56;
  const headH = size * 0.46;
  const eyeY = headY + headH * 0.42;
  const eyeR = size * 0.05;
  const leftEyeX = headX + headW * 0.3;
  const rightEyeX = headX + headW * 0.7;
  const mouthW = size * 0.2;
  const mouthX = size * 0.5 - mouthW / 2;
  const mouthY = headY + headH * 0.72;
  const happy = state === 'celebrate';

  return (
    <View
      style={{ width: size, height: size }}
      accessibilityRole="image"
      accessibilityLabel={t(`tutor.companion.a11y.${state}`)}
      accessibilityLiveRegion="polite"
    >
      {/* Listening pulse ring */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.ring,
          {
            borderColor: VIOLET,
            width: headW * 1.1,
            height: headW * 1.1,
            borderRadius: (headW * 1.1) / 2,
            left: size * 0.5 - (headW * 1.1) / 2,
            top: headY + headH * 0.35 - (headW * 1.1) / 2,
            opacity: ringOpacity,
            transform: [{ scale: ringScale }],
          },
        ]}
      />

      <Animated.View style={{ transform: [{ translateY: Animated.add(floatY, hopY) }] }}>
        <Svg width={size} height={size}>
          {/* antenna */}
          <Line x1={size * 0.5} y1={headY} x2={size * 0.5} y2={headY - size * 0.08} stroke={VIOLET_DEEP} strokeWidth={size * 0.02} strokeLinecap="round" />
          <Circle cx={size * 0.5} cy={headY - size * 0.1} r={size * 0.035} fill={VIOLET} />
          {/* body */}
          <Rect x={size * 0.3} y={headY + headH * 0.92} width={size * 0.4} height={size * 0.24} rx={size * 0.08} fill={VIOLET} opacity={0.9} />
          {/* head */}
          <Rect x={headX} y={headY} width={headW} height={headH} rx={size * 0.12} fill={VIOLET} />
          <Rect x={headX + headW * 0.08} y={headY + headH * 0.1} width={headW * 0.84} height={headH * 0.8} rx={size * 0.09} fill={FACE} />
        </Svg>

        {/* eyes (blink + look up) */}
        <Animated.View
          pointerEvents="none"
          style={{ position: 'absolute', left: 0, top: 0, transform: [{ translateY: eyeShiftY }] }}
        >
          {[leftEyeX, rightEyeX].map((cx, i) => (
            <Animated.View
              key={i}
              style={{
                position: 'absolute',
                left: cx - eyeR,
                top: eyeY - eyeR,
                width: eyeR * 2,
                height: eyeR * 2,
                borderRadius: eyeR,
                backgroundColor: VIOLET_DEEP,
                transform: [{ scaleY: blink }],
              }}
            />
          ))}
        </Animated.View>

        {/* mouth (speaks / smiles) */}
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: mouthX,
            top: mouthY,
            width: mouthW,
            height: happy ? size * 0.05 : mouth.interpolate({ inputRange: [0, 1], outputRange: [size * 0.012, size * 0.07] }),
            borderRadius: size * 0.03,
            backgroundColor: VIOLET_DEEP,
            borderBottomLeftRadius: happy ? mouthW / 2 : size * 0.03,
            borderBottomRightRadius: happy ? mouthW / 2 : size * 0.03,
          }}
        />
      </Animated.View>

      {/* thinking dots */}
      {state === 'thinking' && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Dot v={dot0} x={size * 0.42} size={size} color={VIOLET} />
          <Dot v={dot1} x={size * 0.5} size={size} color={VIOLET} />
          <Dot v={dot2} x={size * 0.58} size={size} color={VIOLET} />
        </View>
      )}

      {/* celebrate sparkles */}
      {state === 'celebrate' && (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: sparkle }]}>
          {[
            { left: size * 0.12, top: size * 0.18 },
            { left: size * 0.82, top: size * 0.24 },
            { left: size * 0.2, top: size * 0.62 },
            { left: size * 0.78, top: size * 0.6 },
          ].map((p, i) => (
            <View key={i} style={[styles.sparkle, { left: p.left, top: p.top, width: size * 0.05, height: size * 0.05, borderRadius: size * 0.025 }]} />
          ))}
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { position: 'absolute', borderWidth: 3 },
  dot: { position: 'absolute' },
  sparkle: { position: 'absolute', backgroundColor: colors.warning },
});
