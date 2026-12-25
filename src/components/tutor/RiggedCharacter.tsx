import type { ComponentType } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import { colors } from '../../theme/colors';
import type { CompanionState } from '../TutorCompanion';
import { useCharacterMotion, type CharacterMotion } from './characterMotion';

export type CharacterComponent = ComponentType<{ motion: CharacterMotion; state: CompanionState; size: number }>;

/**
 * Wraps a rigged character (its parts animate from shared drivers) with the listening ring and the
 * motion hook, so TutorAvatar just picks the character. docs/features/ai-tutor-avatar.
 */
export function RiggedCharacter({ Comp, state, size }: { Comp: CharacterComponent; state: CompanionState; size: number }) {
  const motion = useCharacterMotion(state);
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
              opacity: motion.listen.interpolate({ inputRange: [0, 1], outputRange: [0.12, 0.5] }),
              transform: [{ scale: motion.listen.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.12] }) }],
            },
          ]}
        />
      ) : null}
      <Comp motion={motion} state={state} size={size} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', borderWidth: 3 },
});
