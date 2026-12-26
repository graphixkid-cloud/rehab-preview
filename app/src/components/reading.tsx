// "Reading your sheet": the page large, a scan line moving over it, and steps that tick off while Claude reads.
// The steps are paced to the usual ~15 s read; the last one waits until the answer arrives.
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';

import { SymbolView } from '@/components/symbol';
import { Body, Button, Text, Title } from '@/components/ui';
import { space, usePalette } from '@/theme';

// What the app looks for. One request with no progress, so no ticks: the current line is highlighted, the rest wait.
const STEPS = ['Finding your exercises', 'Checking how many times and how long', 'Reading your PT’s handwriting', 'Matching each exercise to a demo'];
const PAPER_W = 210;
const PAPER_H = Math.round(PAPER_W * (11 / 8.5));

export function Reading({ pages, onCancel }: { pages: { uri: string }[]; onCancel: () => void }) {
  const c = usePalette();
  const [step, setStep] = useState(0);
  const [sweep] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const timers = [4000, 8000, 12000, 25000].map((ms, i) => setTimeout(() => setStep(i + 1), ms));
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
          {pages.length > 1 ? <View style={[styles.paper, styles.behind, { backgroundColor: c.surface, borderColor: c.border }]} /> : null}
          <View style={[styles.paper, { borderColor: c.border, backgroundColor: c.surface }]}>
            <Image source={pages[0]?.uri} style={StyleSheet.absoluteFill} contentFit="contain" accessibilityIgnoresInvertColors />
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
        <View style={{ gap: 12, marginTop: space.xs }}>
          {STEPS.map((t, i) => {
            const now = Math.min(step, STEPS.length - 1) === i;
            const done = i < Math.min(step, STEPS.length - 1);
            return (
              <View key={t} style={styles.row} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                <View style={styles.mark}>
                  {now ? (
                    <SymbolView name="sparkle.magnifyingglass" size={20} tintColor={c.accent} />
                  ) : done ? (
                    <SymbolView name="checkmark.circle.fill" size={20} tintColor={c.ok} />
                  ) : (
                    <View style={[styles.dot, { backgroundColor: c.border }]} />
                  )}
                </View>
                <Text style={{ flex: 1, fontSize: 17, color: now || done ? c.text : c.text2, fontWeight: now ? '600' : '400' }}>{t}</Text>
              </View>
            );
          })}
        </View>
        <Body muted style={{ fontSize: 15, marginTop: space.sm }}>
          {step >= 4 ? 'Still reading. Handwriting can take a little longer.' : 'Usually about 15 seconds.'}
        </Body>
        <Button title="Cancel" kind="plain" onPress={onCancel} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  paper: {
    position: 'absolute',
    inset: 0,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    boxShadow: '0 10px 24px rgba(0,0,0,0.14)',
  },
  behind: { transform: [{ rotate: '4deg' }, { translateX: 8 }] },
  beam: { position: 'absolute', left: 0, right: 0, top: -36, height: 40 },
  glow: { flex: 1 },
  line: { height: 3, borderRadius: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  mark: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
