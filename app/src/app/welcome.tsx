// Welcome, from the test build (Rick, 22 Dec): photo, three steps, Get started. No account needed; scanning comes next.
import { Image } from 'expo-image';
import { Redirect, router } from 'expo-router';
import * as AppleAuthentication from 'expo-apple-authentication';
import { Alert, ScrollView, StyleSheet, useColorScheme, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SymbolView, type SFSymbol } from '@/components/symbol';
import { Body, Button, Text } from '@/components/ui';
import { startSession } from '@/lib/api';
import { googleSession } from '@/lib/google';
import { useStore, type Session } from '@/lib/store';
import { ANDROID, COLUMN, DEVICE, space, useLayout, usePalette } from '@/theme';

const STEPS: [SFSymbol, string, string][] = [
  ['camera', 'Bring in your plan', 'Take a photo of the sheet your PT gave you.'],
  ['checklist', 'Answer any questions', 'If a number is hard to read, the app asks you.'],
  ['speaker.wave.2', 'Follow along', 'Watch each exercise while a voice counts your reps.'],
];

const HERO = {
  w: { light: require('../../assets/images/welcome/heel-w-sage.jpg'), dark: require('../../assets/images/welcome/heel-w-night.jpg') },
  m: { light: require('../../assets/images/welcome/heel-m-sage.jpg'), dark: require('../../assets/images/welcome/heel-m-night.jpg') },
};

export default function Welcome() {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { signIn, prefs, plan, session } = useStore();
  const dark = useColorScheme() === 'dark';
  const who = prefs.demonstrator === 'm' ? 'm' : 'w';
  const { width, height, wide, split, fontScale } = useLayout();
  // Short phones and larger text sizes: a shorter photo, so the three steps fit above the buttons.
  const tight = height < 900 || fontScale > 1.1;
  // Simulator only: Apple sign-in can't finish there. Needs EXPO_PUBLIC_DEV_TOKEN in app/.env.local; never in release builds.
  const devToken = __DEV__ ? process.env.EXPO_PUBLIC_DEV_TOKEN : undefined;

  async function enter(s: Session) {
    const { signedIn, hasPlan, reached } = await signIn(s);
    if (!signedIn) return;
    if (hasPlan) {
      return Alert.alert('Welcome back', `Your plan is on this ${DEVICE}. To get reminders here, turn them on in Settings.`);
    }
    if (reached) Alert.alert('No saved plan yet', 'You’re signed in, but this account has no plan. Scan your sheet, and it’s saved with your account.');
    else Alert.alert('Couldn’t look for your plan', 'You’re signed in. Your plan shows up here once MendPace can reach the internet, or you can scan your sheet.');
  }

  async function haveAccount() {
    if (devToken) {
      return enter({ token: devToken, expiresAt: Math.floor(Date.now() / 1000) + 30 * 86400, userId: 'dev', name: 'Rick', kind: 'dev' });
    }
    if (ANDROID) {
      const s = await googleSession();
      if (s) await enter(s);
      return;
    }
    try {
      const cred = await AppleAuthentication.signInAsync({ requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME] });
      if (!cred.identityToken) return;
      const s = await startSession(cred.identityToken);
      await enter({ token: s.token, expiresAt: s.expiresAt, userId: cred.user, name: cred.fullName?.givenName ?? null, kind: 'apple' });
    } catch (e) {
      if ((e as { code?: string }).code !== 'ERR_REQUEST_CANCELED') Alert.alert("Couldn't sign in", (e as Error).message);
    }
  }

  // Signed in, and the plan came back from the account: now, or later if the phone was offline.
  if (plan && session && session.kind !== 'device') return <Redirect href="/" />;

  // The welcome photo, faded into the page at the edge that meets the text.
  function hero(style: object, fade: 'bottom' | 'right') {
    return (
      <View style={[style, split && { position: 'relative', flex: 1 }]}>
        <Image
          source={HERO[who][dark ? 'dark' : 'light']}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          accessible
          contentPosition={{ left: split ? '20%' : '50%', top: '88%' }}
          accessibilityLabel={`${who === 'm' ? 'A man' : 'A woman'} lying on a mat at home, doing a knee exercise`}
        />
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              experimental_backgroundImage: `linear-gradient(${fade === 'right' ? '90deg' : '180deg'}, ${c.canvas}00 ${fade === 'right' ? 70 : 62}%, ${c.canvas} 100%)`,
            },
          ]}
        />
      </View>
    );
  }

  return (
    // Phone: photo on top, steps, buttons at the bottom. iPad: the same in a centred column with a shorter photo;
    // iPad landscape: photo on the left half, steps and buttons on the right.
    <View style={{ flex: 1, backgroundColor: c.canvas, flexDirection: split ? 'row' : 'column' }}>
      {split ? hero({}, 'right') : null}
      <View style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ paddingBottom: space.md, paddingTop: split ? insets.top + space.xl : 0 }}>
          {split ? null : hero(wide ? { height: Math.min(width / 1.6, height * 0.42) } : { aspectRatio: tight ? 2.4 : 16 / 10 }, 'bottom')}
          <View
            style={{
              paddingHorizontal: space.lg,
              gap: tight ? space.md : space.lg,
              marginTop: split ? 0 : -6,
              width: '100%',
              maxWidth: COLUMN,
              alignSelf: 'center',
            }}>
            <Text accessibilityRole="header" maxFontSizeMultiplier={1.1} style={[styles.h1, { color: c.text }]}>
              Your PT’s exercise plan, turned into guided sessions
            </Text>
            <View style={{ gap: space.md }}>
              {STEPS.map(([icon, t, b], i) => (
                <View key={t} style={styles.step}>
                  <SymbolView name={icon} size={24} tintColor={c.accent} style={{ marginTop: 2 }} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Body style={{ fontWeight: '600' }}>
                      {i + 1}. {t}
                    </Body>
                    <Body muted>{b}</Body>
                  </View>
                </View>
              ))}
            </View>
          </View>
        </ScrollView>
        <View
          style={{
            paddingHorizontal: space.md,
            paddingTop: space.md,
            paddingBottom: insets.bottom + space.sm,
            gap: space.xs,
            width: '100%',
            maxWidth: COLUMN,
            alignSelf: 'center',
          }}>
          {/* Text that scrolls under the buttons fades out here instead of being cut off at the button's edge. */}
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: -space.lg,
              height: space.lg,
              experimental_backgroundImage: `linear-gradient(180deg, ${c.canvas}00 0%, ${c.canvas} 100%)`,
            }}
          />
          <Button title="Get started" onPress={() => router.push('/camera')} />
          <Body muted style={{ textAlign: 'center', fontSize: 15 }}>
            No account needed. Your first session is free, then it’s a subscription or pass.
          </Body>
          <View style={styles.links}>
            <Button title={devToken ? 'I have an account (test)' : 'I have an account'} kind="plain" onPress={haveAccount} />
            {__DEV__ ? (
              <Button title="I’m a PT" kind="plain" onPress={() => Alert.alert('Coming later', 'The free therapist mode isn’t in this test build yet.')} />
            ) : null}
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  h1: { fontSize: 32, lineHeight: 35, fontWeight: '500', letterSpacing: -0.8 },
  step: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  links: { flexDirection: 'row', justifyContent: 'center' },
});
