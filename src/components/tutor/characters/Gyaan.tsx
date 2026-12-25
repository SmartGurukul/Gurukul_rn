import { Animated } from 'react-native';
import Svg, { Circle, Ellipse, G, Line, Path, Polygon, Rect } from 'react-native-svg';

import type { CompanionState } from '../../TutorCompanion';
import type { CharacterMotion } from '../characterMotion';

const AG = Animated.createAnimatedComponent(G);
const AEllipse = Animated.createAnimatedComponent(Ellipse);
const ACircle = Animated.createAnimatedComponent(Circle);

const SPARKS = [
  { x: -130, y: -40 },
  { x: 130, y: -30 },
  { x: -120, y: 120 },
  { x: 125, y: 120 },
];

/** Gyaan the study-bot — violet robot in a grad cap. Rigged: blink, talk, breathe, antenna think, cheer. */
export function Gyaan({ motion, state, size }: { motion: CharacterMotion; state: CompanionState; size: number }) {
  const { breathe, blink, mouth, think, listen, cheer } = motion;
  const speaking = state === 'speaking';
  const celebrate = state === 'celebrate';

  const scale = Animated.add(
    breathe.interpolate({ inputRange: [0, 1], outputRange: [0.99, 1.012] }),
    cheer.interpolate({ inputRange: [0, 1], outputRange: [0, 0.05] }),
  );
  const translateY = Animated.add(
    breathe.interpolate({ inputRange: [0, 1], outputRange: [1.5, -1.5] }),
    cheer.interpolate({ inputRange: [0, 1], outputRange: [0, -20] }),
  );
  const rotation = listen.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-4deg'] });
  const eyeRy = blink.interpolate({ inputRange: [0, 1], outputRange: [14, 2] });
  const eyeUp = think.interpolate({ inputRange: [0, 1], outputRange: [0, -5] });
  const mouthRy = mouth.interpolate({ inputRange: [0, 1], outputRange: [2.5, 12] });
  const antenna = think.interpolate({ inputRange: [0, 1], outputRange: [1, 0.3] });

  return (
    <Svg viewBox="0 0 512 512" width={size} height={size}>
      <AG originX={256} originY={268} scale={scale} translateY={translateY} rotation={rotation}>
        <G transform="translate(256,268) scale(1.28)">
          {celebrate
            ? SPARKS.map((s, i) => (
                <ACircle key={i} cx={s.x} cy={s.y} r={6} fill="#F5A70A" opacity={cheer.interpolate({ inputRange: [0, 1], outputRange: [0.15, 1] })} />
              ))
            : null}
          {/* body + arms */}
          <Rect x={-70} y={60} rx={26} ry={26} width={140} height={95} fill="#6D28D9" />
          <Circle cx={0} cy={100} r={20} fill="#F5A70A" />
          <Line x1={-70} y1={80} x2={-110} y2={120} stroke="#6D28D9" strokeWidth={14} strokeLinecap="round" />
          <Line x1={70} y1={80} x2={110} y2={120} stroke="#6D28D9" strokeWidth={14} strokeLinecap="round" />
          {/* antenna (pulses while thinking) */}
          <Line x1={0} y1={-118} x2={0} y2={-150} stroke="#6D28D9" strokeWidth={7} />
          <ACircle cx={0} cy={-156} r={11} fill="#F5A70A" opacity={state === 'thinking' ? antenna : 1} />
          {/* head */}
          <Rect x={-100} y={-118} rx={36} ry={36} width={200} height={175} fill="#7C3AED" />
          <Rect x={-100} y={-118} rx={36} ry={36} width={200} height={175} fill="none" stroke="#6D28D9" strokeWidth={5} />
          <Rect x={-78} y={-92} rx={26} ry={26} width={156} height={128} fill="#F5F0FF" />
          {/* cap */}
          <G transform="translate(0,-120)">
            <Polygon points="-72,0 0,-30 72,0 0,30" fill="#F5A70A" />
            <Polygon points="-72,0 0,-30 72,0 0,30" fill="none" stroke="#A86A00" strokeWidth={3} />
            <Line x1={34} y1={14} x2={34} y2={46} stroke="#A86A00" strokeWidth={4} />
            <Circle cx={34} cy={50} r={7} fill="#A86A00" />
          </G>
          {/* eyes (blink + look-up) */}
          <AG translateY={eyeUp}>
            <AEllipse cx={-40} cy={-40} rx={14} ry={eyeRy} fill="#1E1633" />
            <Circle cx={-44} cy={-44} r={4} fill="#FFFFFF" />
            <AEllipse cx={40} cy={-40} rx={14} ry={eyeRy} fill="#1E1633" />
            <Circle cx={36} cy={-44} r={4} fill="#FFFFFF" />
          </AG>
          {/* mouth */}
          {speaking ? (
            <AEllipse cx={0} cy={8} rx={16} ry={mouthRy} fill="#1E1633" />
          ) : (
            <Path d="M -21.6 4.4 Q 0 27.8 21.6 4.4" stroke="#1E1633" strokeWidth={6.3} fill="none" strokeLinecap="round" />
          )}
        </G>
      </AG>
    </Svg>
  );
}
