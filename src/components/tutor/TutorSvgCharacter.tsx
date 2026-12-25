import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { colors } from '../../theme/colors';
import type { CompanionState } from '../TutorCompanion';

/**
 * A tutor character rendered from an inlined SVG (brand-studio art) with the same five animated states
 * as the code-drawn companion, driven only by `state`. The art is a fixed pose, so the states are
 * expressed as motion over it (bob, a listening ring, a thinking wobble, a speaking "talk" pulse, a
 * celebrate bounce) rather than pose changes. Honours OS reduce-motion by holding still.
 * Phase 2 of docs/features/ai-tutor-avatar; a later pass can swap these for true Lottie clips.
 */
interface Props {
  svg: string;
  state: CompanionState;
  size: number;
}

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

export function TutorSvgCharacter({ svg, state, size }: Props) {
  const reduce = useReduceMotion();
  const [bob] = useState(() => new Animated.Value(0));
  const [talk] = useState(() => new Animated.Value(0));
  const [wobble] = useState(() => new Animated.Value(0));
  const [ring] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const loops: Animated.CompositeAnimation[] = [];
    const start = (v: Animated.Value, to: number, duration: number, easing = Easing.inOut(Easing.ease)) => {
      v.setValue(0);
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(v, { toValue: to, duration, easing, useNativeDriver: true }),
          Animated.timing(v, { toValue: 0, duration, easing, useNativeDriver: true }),
        ]),
      );
      loops.push(loop);
      loop.start();
    };
    // Reset everything, then drive only what this state needs.
    [bob, talk, wobble, ring].forEach((v) => v.stopAnimation(() => v.setValue(0)));
    if (!reduce) {
      switch (state) {
        case 'idle':
          start(bob, 1, 1500);
          break;
        case 'listening':
          start(ring, 1, 1100, Easing.out(Easing.ease));
          start(bob, 1, 1800);
          break;
        case 'thinking':
          start(wobble, 1, 700);
          break;
        case 'speaking':
          start(talk, 1, 180, Easing.inOut(Easing.quad));
          break;
        case 'celebrate':
          start(bob, 1, 320, Easing.out(Easing.quad));
          break;
      }
    }
    return () => loops.forEach((l) => l.stop());
  }, [state, reduce, bob, talk, wobble, ring]);

  const translateY = bob.interpolate({
    inputRange: [0, 1],
    outputRange: [0, state === 'celebrate' ? -size * 0.08 : -size * 0.03],
  });
  const scale = talk.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] });
  const rotate = wobble.interpolate({ inputRange: [0, 1], outputRange: ['-4deg', '4deg'] });

  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      {state === 'listening' ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.ring,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              borderColor: colors.primary,
              opacity: ring.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] }),
              transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1.18] }) }],
            },
          ]}
        />
      ) : null}
      <Animated.View style={{ transform: [{ translateY }, { scale }, { rotate }] }}>
        <SvgXml xml={svg} width={size} height={size} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', borderWidth: 3 },
});
