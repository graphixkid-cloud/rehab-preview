// P04 · Before the camera: show what a good scan looks like, then the phone asks once for camera access.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { StyleSheet, View } from 'react-native';

import { Body, Button, Screen, Title } from '@/components/ui';
import { radius, space, usePalette } from '@/theme';

const TIPS: [SFSymbol, string, string][] = [
  ['rectangle.portrait', 'Lay the page flat', 'On a table works best. Smooth out any folds.'],
  ['sun.max', 'Use good light', 'Daylight or a bright room. Avoid shine on the paper.'],
  ['viewfinder', 'Fit the whole page', 'The camera finds the edges and takes the photo for you.'],
  ['doc.on.doc', 'Scan every page', 'Two pages? Scan both before you tap Save.'],
];

export default function CameraIntro() {
  const c = usePalette();
  return (
    <Screen
      footer={
        <>
          <Button title="Scan my sheet" onPress={() => router.push({ pathname: '/scan', params: { go: 'scan' } })} />
          <Button title="Choose photos I already took" kind="plain" onPress={() => router.push({ pathname: '/scan', params: { go: 'photos' } })} />
        </>
      }>
      <View style={[styles.stage, { backgroundColor: c.accentSubtle }]} accessible accessibilityLabel="An exercise sheet lying flat, framed by the camera">
        <View style={styles.paperWrap}>
          <Image source={require('../../assets/images/welcome/sheet.jpg')} style={styles.paper} contentFit="cover" />
          {(['tl', 'tr', 'bl', 'br'] as const).map((k) => (
            <View
              key={k}
              style={[
                styles.corner,
                { borderColor: c.accent },
                k[0] === 't' ? { top: -8, borderTopWidth: 4 } : { bottom: -8, borderBottomWidth: 4 },
                k[1] === 'l' ? { left: -8, borderLeftWidth: 4 } : { right: -8, borderRightWidth: 4 },
              ]}
            />
          ))}
        </View>
      </View>

      <Title>Scan your exercise sheet</Title>
      <Body>The app reads the exercises and the numbers your PT wrote, even handwriting.</Body>

      <View style={{ gap: space.md }}>
        {TIPS.map(([icon, t, b]) => (
          <View key={t} style={styles.tip}>
            <View style={[styles.icon, { backgroundColor: c.accentSubtle }]}>
              <SymbolView name={icon} size={22} tintColor={c.accent} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Body style={{ fontWeight: '600' }}>{t}</Body>
              <Body muted style={{ fontSize: 15, lineHeight: 21 }}>
                {b}
              </Body>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.tip}>
        <SymbolView name="lock.fill" size={16} tintColor={c.text2} style={{ marginTop: 3 }} />
        <Body muted style={{ flex: 1, fontSize: 15, lineHeight: 21 }}>
          Photos are used only to set up your plan. You choose what, if anything, your PT sees. Your phone asks once for camera access.
        </Body>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stage: { height: 200, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', borderCurve: 'continuous', overflow: 'hidden' },
  paperWrap: { width: 120, height: 156, transform: [{ rotate: '-4deg' }] },
  paper: { width: '100%', height: '100%', borderRadius: 4, boxShadow: '0 6px 16px rgba(0,0,0,0.18)' },
  corner: { position: 'absolute', width: 26, height: 26, borderRadius: 4 },
  tip: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  icon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderCurve: 'continuous' },
});
