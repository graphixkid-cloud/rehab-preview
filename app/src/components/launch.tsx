// "Settle": the launch animation (ends on Figma S01 · Splash, 16:47). The dot rises, two hands travel round the ring and meet,
// drawing the white arc behind them, then fade into the finished mark. It starts on plain green, the same as the static launch screen.
// (That one needs an image, or Expo makes it white: tools/build_launch.py makes a transparent one.)
import { useEffect, useEffectEvent, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

const GREEN = '#3C6351';
// The mark sits in a 104 pt box at the top of the 213 pt stack (104 + 20 + 46 + 20 + 23), drawn here in a box as wide as it is high.
const BOX = 214;
const CX = BOX / 2;
const CY = 52.5;
const R = 35.75;
const SWEEP = 1.775; // 101.7°
const LEAVE = 1910; // the screen underneath starts to show
const END = 2130;

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** 0 before a, 1 after b (milliseconds), with a soft start and stop. */
function ease(a: number, b: number, t: number) {
  'worklet';
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
}

/** Where a hand is, in radians from 12 o'clock. Both start at the lower left and meet in the middle of the arc. */
function angle(left: boolean, t: number) {
  'worklet';
  const start = left ? -0.75 * Math.PI + 0.191 : 1.25 * Math.PI - 0.191;
  return start + (SWEEP / 2 - start) * ease(440, 1436, t);
}

function hand(left: boolean, t: number) {
  'worklet';
  const a = angle(left, t);
  const opacity = ease(344, 491, t) * (1 - ease(1311, 1587, t));
  return { cx: CX + R * Math.sin(a), cy: CY - R * Math.cos(a), r: 4.875 + 1.25 * opacity, opacity };
}

function dot(t: number) {
  'worklet';
  const opacity = ease(0, 415, t);
  return { cy: CY + 12 * (1 - opacity), opacity };
}

/** The part of the white arc the hands have passed. */
function arc(t: number) {
  'worklet';
  const at = (a: number) => `${(CX + R * Math.sin(a)).toFixed(3)} ${(CY - R * Math.cos(a)).toFixed(3)}`;
  const piece = (from: number, to: number) => `M${at(from)}A${R} ${R} 0 0 1 ${at(to)}`;
  if (t >= 1436) return piece(0, SWEEP);
  const left = angle(true, t);
  const right = angle(false, t);
  return (left > 0 ? piece(0, left) : '') + (right < SWEEP ? piece(right, SWEEP) : '') || 'M0 0';
}

/** Covers the app from the first frame. Plays once `go` is true, then fades into whatever screen is underneath. onStart hides the static launch screen; still = Reduce Motion is on. */
export function Launch({ go, onStart, onLeave, onEnd }: { go: boolean; onStart: (still: boolean) => void; onLeave: () => void; onEnd: () => void }) {
  const still = useReducedMotion();
  const t = useSharedValue(0);

  const play = useEffectEvent(() => {
    onStart(still);
    // One clock for everything. Reduce Motion is handled below: the finished mark and words are there from the start and only fade.
    // It also says when it is over: it can start a little late, and a timer would then cut the last fade short.
    t.set(
      withTiming(END, { duration: END, easing: Easing.linear, reduceMotion: ReduceMotion.Never }, () => {
        'worklet';
        scheduleOnRN(onEnd);
      }),
    );
  });
  useAnimatedReaction(
    () => t.get() >= LEAVE + 80,
    (leaving, before) => {
      if (leaving && !before) scheduleOnRN(onLeave);
    },
  );
  const end = useEffectEvent(onEnd);
  useEffect(() => {
    if (!go) return;
    let rescue: ReturnType<typeof setTimeout>;
    // Two frames for the screen underneath to be drawn, so the animation doesn't start with a stutter.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        play();
        rescue = setTimeout(() => end(), END + 2000); // never leave the app covered
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(rescue);
    };
  }, [go]);

  const ringProps = useAnimatedProps(() => ({ opacity: still ? 1 : ease(170, 450, t.get()) }));
  const arcProps = useAnimatedProps(() => ({ d: arc(still ? END : t.get()) }));
  const leftProps = useAnimatedProps(() => hand(true, still ? END : t.get()));
  const rightProps = useAnimatedProps(() => hand(false, still ? END : t.get()));
  const dotProps = useAnimatedProps(() => dot(still ? END : t.get()));
  // Every shape also gets its first values as plain props: Android crashes if it draws a circle that has no cx, cy or r, and
  // the animated ones can be missing for a frame.
  const first = still ? END : 0;
  const title = useAnimatedStyle(() => ({ opacity: still ? 1 : ease(758, 1277, t.get()) }));
  const line = useAnimatedStyle(() => ({ opacity: still ? 1 : ease(1010, 1503, t.get()) }));
  const lockup = useAnimatedStyle(() => ({ opacity: 1 - ease(1760, 1950, t.get()) }));
  const cover = useAnimatedStyle(() => ({ opacity: 1 - ease(LEAVE, END, t.get()) }));

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.cover, cover]}
      accessible
      accessibilityViewIsModal
      accessibilityLabel="MendPace. Your PT’s plan, at your pace">
      <Animated.View style={[styles.stack, lockup]}>
        <Svg width={BOX} height={BOX} style={StyleSheet.absoluteFill}>
          <AnimatedCircle animatedProps={ringProps} cx={CX} cy={CY} r={R} stroke="#759183" strokeWidth={9.75} fill="none" />
          <AnimatedPath animatedProps={arcProps} d={arc(first)} stroke="#FFFFFF" strokeWidth={9.75} strokeLinecap="round" fill="none" />
          <AnimatedCircle animatedProps={leftProps} {...hand(true, first)} fill="#FFFFFF" />
          <AnimatedCircle animatedProps={rightProps} {...hand(false, first)} fill="#FFFFFF" />
          <AnimatedCircle animatedProps={dotProps} {...dot(first)} cx={CX} r={8.125} fill="#FFFFFF" />
        </Svg>
        {/* Only once the fonts are in, or it would be drawn in the system font. Wider than the box, so a word never wraps. */}
        {go ? (
          <View style={styles.words}>
            <Animated.View style={title}>
              <Text allowFontScaling={false} style={styles.title}>
                MendPace
              </Text>
            </Animated.View>
            <Animated.View style={line}>
              <Text allowFontScaling={false} style={styles.line}>
                Your PT’s plan, at your pace
              </Text>
            </Animated.View>
          </View>
        ) : null}
      </Animated.View>
    </Animated.View>
  );
}

let played = false;

/** Once per cold launch: not again when the app comes back from the background. */
export function useLaunch() {
  const [phase, setPhase] = useState<'cover' | 'leaving' | 'gone'>(played ? 'gone' : 'cover');
  return {
    phase,
    leave: () => setPhase('leaving'),
    end: () => {
      played = true;
      setPhase('gone');
    },
  };
}

const styles = StyleSheet.create({
  cover: { backgroundColor: GREEN, alignItems: 'center', justifyContent: 'center' },
  stack: { width: BOX, height: BOX },
  words: { position: 'absolute', top: 124.5, left: -60, right: -60, alignItems: 'center', gap: 20 },
  // iOS sets this line 3 pt higher in its 46 pt than Figma does.
  title: { top: 3, fontFamily: 'HankenGrotesk_600SemiBold', fontSize: 40, lineHeight: 46, letterSpacing: -0.8, color: '#FFFFFF' },
  line: { fontFamily: 'HankenGrotesk_400Regular', fontSize: 16, lineHeight: 23, color: '#DFE8DF' },
});
