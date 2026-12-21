// First launch: what MendPace does, then Sign in with Apple. No email or password.
import * as AppleAuthentication from 'expo-apple-authentication';
import { useState } from 'react';
import { Alert, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Body, Button, Title } from '@/components/ui';
import { startSession } from '@/lib/api';
import { useStore } from '@/lib/store';
import { space, usePalette } from '@/theme';

const POINTS = [
  ['Snap your sheet', 'Take a photo of the exercise sheet from your physical therapist.'],
  ['Get your plan', 'MendPace reads it and builds your sessions, with a short demo for each exercise.'],
  ['Follow along', 'Counts, holds and rests are paced for you, even offline.'],
];

export default function Welcome() {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const dark = useColorScheme() === 'dark';
  const { signIn } = useStore();
  const [busy, setBusy] = useState(false);

  async function apple() {
    setBusy(true);
    try {
      const cred = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME],
      });
      if (!cred.identityToken) throw new Error('no token');
      const s = await startSession(cred.identityToken);
      const name = cred.fullName?.givenName ?? null;
      await signIn({ token: s.token, expiresAt: s.expiresAt, userId: cred.user, name });
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code !== 'ERR_REQUEST_CANCELED') {
        Alert.alert("Couldn't sign in", (e as Error).message || 'Check your internet connection and try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  // Simulator only: Apple sign-in often can't finish there. Needs EXPO_PUBLIC_DEV_TOKEN in app/.env.local (never committed);
  // release builds never show this.
  const devToken = __DEV__ ? process.env.EXPO_PUBLIC_DEV_TOKEN : undefined;
  async function devSignIn() {
    await signIn({ token: devToken!, expiresAt: Math.floor(Date.now() / 1000) + 30 * 86400, userId: 'dev', name: 'Rick' });
  }

  return (
    <View style={[styles.root, { backgroundColor: c.canvas, paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.md }]}>
      <View style={{ gap: space.sm }}>
        <Text style={[styles.brand, { color: c.accent }]}>MendPace</Text>
        <Title>Your home exercises, paced for you.</Title>
      </View>
      <View style={{ gap: space.lg }}>
        {POINTS.map(([head, text], i) => (
          <View key={head} style={styles.point}>
            <View style={[styles.num, { backgroundColor: c.accentSubtle }]}>
              <Text style={{ color: c.accent, fontWeight: '700', fontSize: 17 }}>{i + 1}</Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Body style={{ fontWeight: '600' }}>{head}</Body>
              <Body muted>{text}</Body>
            </View>
          </View>
        ))}
      </View>
      <View style={{ gap: space.md }}>
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={dark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
          cornerRadius={16}
          style={{ height: 54, opacity: busy ? 0.5 : 1 }}
          onPress={busy ? () => {} : apple}
        />
        {devToken ? <Button title="Test sign-in (Mac simulator only)" kind="secondary" onPress={devSignIn} /> : null}
        <Body muted style={{ fontSize: 13, lineHeight: 18, textAlign: 'center' }}>
          MendPace follows your therapist’s plan. It doesn’t diagnose or replace your PT. If something hurts more than
          your PT said is OK, stop and call them.
        </Body>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: space.lg, justifyContent: 'space-between' },
  brand: { fontSize: 17, fontWeight: '700', letterSpacing: 0.3 },
  point: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  num: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});
