import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing } from 'react-native';

import type { CompanionState } from '../TutorCompanion';

/**
 * Shared animation drivers for the rigged tutor characters (docs/features/ai-tutor-avatar). Each
 * character maps these 0..1 values onto its own parts (eyes, mouth, body, limbs) so the motion lives
 * *inside* the character instead of bobbing the whole image. Honours OS reduce-motion by holding the
 * drivers at rest. A later pass can replace the rigs with hand-animated Lottie without touching callers.
 */
export interface CharacterMotion {
  /** Slow in/out for the idle "breathe" (body scale) and gentle bob. */
  breathe: Animated.Value;
  /** 1 for a frame at each blink, else 0 (eyes squash closed). */
  blink: Animated.Value;
  /** Mouth openness while speaking, 0..1 oscillating; 0 when not speaking. */
  mouth: Animated.Value;
  /** Look-up / ponder for thinking, 0..1. */
  think: Animated.Value;
  /** Lean toward the student for listening, 0..1 (pulsing). */
  listen: Animated.Value;
  /** Celebrate bounce + sparkle, 0..1 bouncing. */
  cheer: Animated.Value;
  /** Whether motion is suppressed (reduce-motion). */
  still: boolean;
}

export function useReduceMotion(): boolean {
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

export function useCharacterMotion(state: CompanionState): CharacterMotion {
  const still = useReduceMotion();
  const [breathe] = useState(() => new Animated.Value(0));
  const [blink] = useState(() => new Animated.Value(0));
  const [mouth] = useState(() => new Animated.Value(0));
  const [think] = useState(() => new Animated.Value(0));
  const [listen] = useState(() => new Animated.Value(0));
  const [cheer] = useState(() => new Animated.Value(0));

  // The slow breathe runs in every state; it is the character's resting life.
  useEffect(() => {
    if (still) {
      breathe.setValue(0.5);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: 1900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(breathe, { toValue: 0, duration: 1900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [still, breathe]);

  // Periodic double-blink, idle/listening/thinking only (a speaking or cheering face stays open).
  useEffect(() => {
    if (still || state === 'speaking' || state === 'celebrate') {
      blink.setValue(0);
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const once = () =>
      Animated.sequence([
        Animated.timing(blink, { toValue: 1, duration: 90, useNativeDriver: true }),
        Animated.timing(blink, { toValue: 0, duration: 110, useNativeDriver: true }),
      ]);
    const schedule = () => {
      timer = setTimeout(() => {
        if (cancelled) return;
        Animated.sequence([once(), Animated.delay(140), once()]).start(() => !cancelled && schedule());
      }, 1600 + Math.random() * 2600);
    };
    schedule();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [still, state, blink]);

  // Per-state driver: mouth while speaking, look-up while thinking, lean while listening, bounce on celebrate.
  useEffect(() => {
    const loops: Animated.CompositeAnimation[] = [];
    const settle = (v: Animated.Value, to: number) => {
      loops.push(Animated.timing(v, { toValue: to, duration: 260, useNativeDriver: true }));
    };
    const pulse = (v: Animated.Value, duration: number, easing = Easing.inOut(Easing.quad)) => {
      v.setValue(0);
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(v, { toValue: 1, duration, easing, useNativeDriver: true }),
          Animated.timing(v, { toValue: 0, duration, easing, useNativeDriver: true }),
        ]),
      );
      loops.push(loop);
    };

    // Rest the ones this state does not use.
    settle(mouth, 0);
    settle(think, state === 'thinking' && !still ? 1 : 0);
    settle(listen, 0);
    settle(cheer, 0);

    if (!still) {
      if (state === 'speaking') {
        pulse(mouth, 150);
      } else if (state === 'listening') {
        pulse(listen, 900, Easing.inOut(Easing.sin));
      } else if (state === 'celebrate') {
        pulse(cheer, 300, Easing.out(Easing.quad));
      }
    }
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [state, still, mouth, think, listen, cheer]);

  return { breathe, blink, mouth, think, listen, cheer, still };
}
