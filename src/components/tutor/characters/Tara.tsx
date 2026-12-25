import { Animated } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Polygon } from 'react-native-svg';

import type { CompanionState } from '../../TutorCompanion';
import type { CharacterMotion } from '../characterMotion';

const AG = Animated.createAnimatedComponent(G);
const AEllipse = Animated.createAnimatedComponent(Ellipse);
const ACircle = Animated.createAnimatedComponent(Circle);

const STAR = '0,-130 36.4,-50.2 123.6,-40.2 59,19.2 76.4,105.2 0,62 -76.4,105.2 -59,19.2 -123.6,-40.2 -36.4,-50.2';
const SPARKS = [
  { x: -120, y: -70 },
  { x: 118, y: -58 },
  { x: -96, y: 90 },
  { x: 104, y: 96 },
];

/** Tara the star — marigold star, violet face. Rigged: blink, talk, breathe, cheer, listen-lean. */
export function Tara({ motion, state, size }: { motion: CharacterMotion; state: CompanionState; size: number }) {
  const { breathe, blink, mouth, think, listen, cheer } = motion;
  const speaking = state === 'speaking';
  const celebrate = state === 'celebrate';

  const scale = Animated.add(
    breathe.interpolate({ inputRange: [0, 1], outputRange: [0.99, 1.015] }),
    cheer.interpolate({ inputRange: [0, 1], outputRange: [0, 0.06] }),
  );
  const translateY = Animated.add(
    breathe.interpolate({ inputRange: [0, 1], outputRange: [2, -2] }),
    cheer.interpolate({ inputRange: [0, 1], outputRange: [0, -22] }),
  );
  const rotation = listen.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-5deg'] });
  const eyeRy = blink.interpolate({ inputRange: [0, 1], outputRange: [11.9, 1.6] });
  const eyeUp = think.interpolate({ inputRange: [0, 1], outputRange: [0, -4] });
  const mouthRy = mouth.interpolate({ inputRange: [0, 1], outputRange: [2.5, 11] });

  return (
    <Svg viewBox="0 0 512 512" width={size} height={size}>
      <AG originX={256} originY={268} scale={scale} translateY={translateY} rotation={rotation}>
        <G transform="translate(256,268) scale(1.28)">
          {/* sparkles while celebrating */}
          {celebrate
            ? SPARKS.map((s, i) => (
                <ACircle
                  key={i}
                  cx={s.x}
                  cy={s.y}
                  r={6}
                  fill="#F5A70A"
                  opacity={cheer.interpolate({ inputRange: [0, 1], outputRange: [0.15, 1] })}
                />
              ))
            : null}
          <Polygon points={STAR} fill="#F5A70A" stroke="#A86A00" strokeWidth={5} strokeLinejoin="round" />
          <Circle cx={0} cy={0} r={72} fill="#F5F0FF" />
          {/* cap */}
          <G transform="translate(2,-70) rotate(-8)">
            <Polygon points="-52,0 0,-21 52,0 0,21" fill="#7C3AED" />
            <Path d="M24 9 L24 34" stroke="#6D28D9" strokeWidth={4} />
            <Circle cx={24} cy={38} r={6} fill="#6D28D9" />
          </G>
          {/* eyes (blink + look-up) */}
          <AG translateY={eyeUp}>
            <AEllipse cx={-34} cy={-12} rx={11.9} ry={eyeRy} fill="#3B1782" />
            <Circle cx={-37.4} cy={-15.4} r={3.4} fill="#FFFFFF" />
            <AEllipse cx={34} cy={-12} rx={11.9} ry={eyeRy} fill="#3B1782" />
            <Circle cx={30.6} cy={-15.4} r={3.4} fill="#FFFFFF" />
          </AG>
          <Circle cx={-42} cy={14} r={10} fill="#A86A00" opacity={0.25} />
          <Circle cx={42} cy={14} r={10} fill="#A86A00" opacity={0.25} />
          {/* mouth: open ellipse while speaking, else a smile */}
          {speaking ? (
            <AEllipse cx={0} cy={30} rx={13} ry={mouthRy} fill="#3B1782" />
          ) : (
            <Path d="M -19.2 26.8 Q 0 47.6 19.2 26.8" stroke="#3B1782" strokeWidth={5.6} fill="none" strokeLinecap="round" />
          )}
        </G>
      </AG>
    </Svg>
  );
}
