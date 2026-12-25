import { Animated } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Polygon } from 'react-native-svg';

import type { CompanionState } from '../../TutorCompanion';
import type { CharacterMotion } from '../characterMotion';

const AG = Animated.createAnimatedComponent(G);
const AEllipse = Animated.createAnimatedComponent(Ellipse);
const ACircle = Animated.createAnimatedComponent(Circle);

const SPARKS = [
  { x: -140, y: -60 },
  { x: 140, y: -50 },
  { x: -120, y: 120 },
  { x: 125, y: 120 },
];

/** Mira the owl — violet owl scholar. Rigged: blink, talk, breathe, wing-flap on cheer, listen-lean. */
export function Mira({ motion, state, size }: { motion: CharacterMotion; state: CompanionState; size: number }) {
  const { breathe, blink, mouth, think, listen, cheer } = motion;
  const speaking = state === 'speaking';
  const celebrate = state === 'celebrate';

  const scale = Animated.add(
    breathe.interpolate({ inputRange: [0, 1], outputRange: [0.99, 1.012] }),
    cheer.interpolate({ inputRange: [0, 1], outputRange: [0, 0.05] }),
  );
  const translateY = Animated.add(
    breathe.interpolate({ inputRange: [0, 1], outputRange: [2, -2] }),
    cheer.interpolate({ inputRange: [0, 1], outputRange: [0, -18] }),
  );
  const rotation = listen.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-5deg'] });
  const pupilRy = blink.interpolate({ inputRange: [0, 1], outputRange: [15.4, 2] });
  const eyeUp = think.interpolate({ inputRange: [0, 1], outputRange: [0, -4] });
  const mouthRy = mouth.interpolate({ inputRange: [0, 1], outputRange: [1.5, 9] });
  const wing = cheer.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-22deg'] });
  const wingR = cheer.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '22deg'] });

  return (
    <Svg viewBox="0 0 512 512" width={size} height={size}>
      <AG originX={256} originY={268} scale={scale} translateY={translateY} rotation={rotation}>
        <G transform="translate(256,268) scale(1.28)">
          {celebrate
            ? SPARKS.map((s, i) => (
                <ACircle key={i} cx={s.x} cy={s.y} r={6} fill="#F5A70A" opacity={cheer.interpolate({ inputRange: [0, 1], outputRange: [0.15, 1] })} />
              ))
            : null}
          {/* ear tufts */}
          <Path d="M -95 -78 l -10 -45 l 46 22 Z" fill="#6D28D9" />
          <Path d="M 95 -78 l 10 -45 l -46 22 Z" fill="#6D28D9" />
          {/* body + belly */}
          <Ellipse cx={0} cy={0} rx={120} ry={140} fill="#7C3AED" />
          <Ellipse cx={0} cy={20} rx={86} ry={100} fill="#EDE4FE" />
          {/* wings (flap on cheer) */}
          <AG originX={-108} originY={-45} rotation={wing}>
            <Ellipse cx={-108} cy={25} rx={28} ry={70} fill="#6D28D9" />
          </AG>
          <AG originX={108} originY={-45} rotation={wingR}>
            <Ellipse cx={108} cy={25} rx={28} ry={70} fill="#6D28D9" />
          </AG>
          {/* cap */}
          <G transform="translate(0,-120)">
            <Polygon points="-66,0 0,-27 66,0 0,27" fill="#F5A70A" />
            <Polygon points="-66,0 0,-27 66,0 0,27" fill="none" stroke="#A86A00" strokeWidth={3} />
            <Path d="M30 12 L30 40" stroke="#A86A00" strokeWidth={4} />
            <Circle cx={30} cy={44} r={6} fill="#A86A00" />
          </G>
          {/* eye discs + pupils (blink + look-up) */}
          <Circle cx={-44} cy={-40} r={40} fill="#FFFFFF" stroke="#F5A70A" strokeWidth={5} />
          <Circle cx={44} cy={-40} r={40} fill="#FFFFFF" stroke="#F5A70A" strokeWidth={5} />
          <AG translateY={eyeUp}>
            <AEllipse cx={-44} cy={-40} rx={15.4} ry={pupilRy} fill="#1E1633" />
            <Circle cx={-48.4} cy={-44.4} r={4.4} fill="#FFFFFF" />
            <AEllipse cx={44} cy={-40} rx={15.4} ry={pupilRy} fill="#1E1633" />
            <Circle cx={39.6} cy={-44.4} r={4.4} fill="#FFFFFF" />
          </AG>
          {/* beak */}
          <Path d="M -13 0 l 26 0 l -13 24 Z" fill="#F5A70A" stroke="#A86A00" strokeWidth={2} />
          {/* mouth */}
          {speaking ? (
            <AEllipse cx={0} cy={44} rx={12} ry={mouthRy} fill="#1E1633" />
          ) : (
            <Path d="M -19.2 36.8 Q 0 57.6 19.2 36.8" stroke="#1E1633" strokeWidth={5.6} fill="none" strokeLinecap="round" />
          )}
          {/* feet */}
          <Path d="M -36 128 l 0 18 m -12 0 l 12 0 l 12 0" stroke="#A86A00" strokeWidth={6} fill="none" strokeLinecap="round" />
          <Path d="M 36 128 l 0 18 m -12 0 l 12 0 l 12 0" stroke="#A86A00" strokeWidth={6} fill="none" strokeLinecap="round" />
        </G>
      </AG>
    </Svg>
  );
}
