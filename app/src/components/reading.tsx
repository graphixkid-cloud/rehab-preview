// "Reading your sheet": the page large, a scan line moving over it, and steps that tick off while Claude reads.
// The steps are paced to the usual ~15 s read; the last one waits until the answer arrives.
import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, Easing, StyleSheet, View } from 'react-native';

import { Body, Text, Title } from '@/components/ui';
import { space, usePalette } from '@/theme';

const STEPS = ['Finding the exercises', 'Reading reps, sets and holds', 'Checking handwriting and notes', 'Matching each exercise to a demo'];
const PAPER_W = 210;
const PAPER_H = Math.round(PAPER_W * (11 / 8.5));

export function Reading({ pages }: { pages: { uri: string }[] }) {
  const c = usePalette();
  const [step, setStep] = useState(0);
  const [sweep] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const timers = [3500, 7500, 11500].map((ms, i) => setTimeout(() => setStep(i + 1), ms));
    let loop: Animated.CompositeAnimation | null = null;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce) return;
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(sweep, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
          Animated.timing(sweep, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        ]),
      );
      loop.start();
    });
    return () => {
      timers.forEach(clearTimeout);
      loop?.stop();
    };
  }, [sweep]);

  const y = sweep.interpolate({ inputRange: [0, 1], outputRange: [0, PAPER_H - 4] });

  return (
    <View style={{ flex: 1, gap: space.lg, paddingTop: space.md }}>
      <View style={{ alignItems: 'center' }}>
        <View style={{ width: PAPER_W, height: PAPER_H }}>
          {pages.length > 1 ? (
            <View style={[styles.paper, styles.behind, { backgroundColor: c.surface, borderColor: c.border }]} />
          ) : null}
          <View style={[styles.paper, { borderColor: c.border, backgroundColor: c.surface }]}>
            <Image source={pages[0]?.uri} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
            <Animated.View pointerEvents="none" style={[styles.beam, { transform: [{ translateY: y }] }]}>
              <View style={[styles.glow, { experimental_backgroundImage: `linear-gradient(180deg, ${c.accent}00 0%, ${c.accent}33 100%)` }]} />
              <View style={[styles.line, { backgroundColor: c.accent }]} />
            </Animated.View>
          </View>
        </View>
        {pages.length > 1 ? (
          <Body muted style={{ marginTop: space.sm, fontSize: 15 }}>
            {pages.length} pages
          </Body>
        ) : null}
      </View>

      <View style={{ gap: space.sm, paddingHorizontal: space.sm }}>
        <Title style={{ fontSize: 26 }}>Reading your sheet…</Title>
        <View style={{ gap: 12, marginTop: space.xs }} accessibilityLiveRegion="polite">
          {STEPS.map((t, i) => {
            const done = i < step;
            const now = i === step;
            return (
              <View key={t} style={styles.row} accessibilityLabel={`${t}${done ? ', done' : now ? ', in progress' : ''}`}>
                <View style={styles.mark}>
                  {done ? (
                    <SymbolView name="checkmark.circle.fill" size={22} tintColor={c.accent} />
                  ) : now ? (
                    <ActivityIndicator size="small" color={c.accent} />
                  ) : (
                    <View style={[styles.dot, { borderColor: c.border }]} />
                  )}
                </View>
                <Text style={{ fontSize: 17, color: done || now ? c.text : c.text2, fontWeight: now ? '600' : '400' }}>{t}</Text>
              </View>
            );
          })}
        </View>
        <Body muted style={{ fontSize: 15, marginTop: space.sm }}>
          Usually about 15 seconds.
        </Body>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  paper: { position: 'absolute', inset: 0, borderRadius: 6, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', boxShadow: '0 10px 24px rgba(0,0,0,0.14)' },
  behind: { transform: [{ rotate: '4deg' }, { translateX: 8 }] },
  beam: { position: 'absolute', left: 0, right: 0, top: -36, height: 40 },
  glow: { flex: 1 },
  line: { height: 3, borderRadius: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  mark: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 18, height: 18, borderRadius: 9, borderWidth: 2 },
});
