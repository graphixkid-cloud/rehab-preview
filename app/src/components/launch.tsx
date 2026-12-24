// "Mend": the launch animation (Figma S01 · Splash, 16:47). The static launch screen shows its first frame,
// assets/images/launch-mark.png, drawn from the same numbers by tools/build_launch.py. Change both together.
import { useEffect, useEffectEvent, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

const GREEN = '#3C6351';
// The mark sits in a 104 pt box at the top of the 213 pt stack (104 + 20 + 46 + 20 + 23), drawn here in a box as wide as it is high.
const BOX = 214;
const CX = BOX / 2;
const CY = 52.5;
const R = 35.75;
const SWEEP = 1.775; // 101.7°
const OPEN = 0.92; // how far apart the two arc ends start
const SMALL = 0.78; // the dot's size at the start
const END = 1510;

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** 0 before a, 1 after b (milliseconds), with a soft start and stop. */
function ease(a: number, b: number, t: number) {
  'worklet';
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * x * (10 + x * (6 * x - 15));
}

/** The white arc in two halves, growing from its ends until they meet. gap 0 = one whole arc. */
function arcs(gap: number) {
  'worklet';
  const at = (a: number) => `${(CX + R * Math.sin(a)).toFixed(3)} ${(CY - R * Math.cos(a)).toFixed(3)}`;
  const half = (SWEEP / 2) * (1 - gap);
  const arc = (from: number, to: number) => `M${at(from)}A${R} ${R} 0 0 1 ${at(to)}`;
  return gap <= 0 ? arc(0, SWEEP) : arc(0, half) + arc(SWEEP - half, SWEEP);
}

/** Covers the app from the first frame. Plays once `go` is true, then fades into whatever screen is underneath. onStart hides the static launch screen; still = Reduce Motion is on. */
export function Launch({ go, onStart, onLeave, onEnd }: { go: boolean; onStart: (still: boolean) => void; onLeave: () => void; onEnd: () => void }) {
  const still = useReducedMotion();
  const t = useSharedValue(0);

  const play = useEffectEvent(() => {
    onStart(still);
    // One clock for everything. Reduce Motion is handled below: nothing moves, the words and the screen only fade.
    t.set(withTiming(END, { duration: END, easing: Easing.linear, reduceMotion: ReduceMotion.Never }));
  });
  const leave = useEffectEvent(onLeave);
  const end = useEffectEvent(onEnd);
  useEffect(() => {
    if (!go) return;
    let timers: ReturnType<typeof setTimeout>[] = [];
    // Two frames for the screen underneath to be drawn, so the animation doesn't start with a stutter.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        play();
        timers = [setTimeout(() => leave(), 1300), setTimeout(() => end(), END + 60)];
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      timers.forEach(clearTimeout);
    };
  }, [go]);

  const arcProps = useAnimatedProps(() => ({ d: arcs(still ? 0 : OPEN * (1 - ease(0, 520, t.get()))) }));
  const dotProps = useAnimatedProps(() => ({ r: 8.125 * (still ? 1 : SMALL + (1 - SMALL) * ease(0, 480, t.get())) }));
  const cover = useAnimatedStyle(() => ({ opacity: 1 - ease(1180, END, t.get()) }));
  const lockup = useAnimatedStyle(() => ({ opacity: 1 - ease(1040, 1250, t.get()) }));
  const title = useAnimatedStyle(() => ({ opacity: ease(0, 590, t.get()) }));
  const line = useAnimatedStyle(() => ({ opacity: ease(230, 810, t.get()) }));

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.cover, cover]}
      accessible
      accessibilityViewIsModal
      accessibilityLabel="MendPace. Your PT’s plan, at your pace">
      <Animated.View style={[styles.stack, lockup]}>
        <Svg width={BOX} height={BOX} style={StyleSheet.absoluteFill}>
          <Circle cx={CX} cy={CY} r={R} stroke="#759183" strokeWidth={9.75} fill="none" />
          <AnimatedPath animatedProps={arcProps} stroke="#FFFFFF" strokeWidth={9.75} strokeLinecap="round" fill="none" />
          <AnimatedCircle animatedProps={dotProps} cx={CX} cy={CY} fill="#FFFFFF" />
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
  title: { fontFamily: 'HankenGrotesk_600SemiBold', fontSize: 40, lineHeight: 46, letterSpacing: -0.8, color: '#FFFFFF' },
  line: { fontFamily: 'HankenGrotesk_400Regular', fontSize: 16, lineHeight: 23, color: '#DFE8DF' },
});
