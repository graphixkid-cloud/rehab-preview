// P03 · Welcome. No account and no questionnaire: the first thing a new patient does is scan their sheet.
import { router } from 'expo-router';
import * as AppleAuthentication from 'expo-apple-authentication';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Body, Button, Title } from '@/components/ui';
import { startSession } from '@/lib/api';
import { useStore } from '@/lib/store';
import { space, usePalette } from '@/theme';

const STEPS = [
  'Scan the sheet your PT gave you',
  'Check the numbers. If one is unclear, you pick the right one',
  'Press start. A calm voice counts every rep and hold',
];

export default function Welcome() {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { signIn } = useStore();
  // Simulator only: Apple sign-in can't finish there. Needs EXPO_PUBLIC_DEV_TOKEN in app/.env.local; never in release builds.
  const devToken = __DEV__ ? process.env.EXPO_PUBLIC_DEV_TOKEN : undefined;

  async function haveAccount() {
    if (devToken) {
      await signIn({ token: devToken, expiresAt: Math.floor(Date.now() / 1000) + 30 * 86400, userId: 'dev', name: 'Rick', kind: 'dev' });
      return Alert.alert('Signed in (test)', 'Plans aren’t backed up online in this test build yet, so scan your sheet to continue.');
    }
    try {
      const cred = await AppleAuthentication.signInAsync({ requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME] });
      if (!cred.identityToken) return;
      const s = await startSession(cred.identityToken);
      await signIn({ token: s.token, expiresAt: s.expiresAt, userId: cred.user, name: cred.fullName?.givenName ?? null, kind: 'apple' });
      Alert.alert('Signed in', 'Plans aren’t backed up online in this test build yet, so scan your sheet to continue.');
    } catch (e) {
      if ((e as { code?: string }).code !== 'ERR_REQUEST_CANCELED') Alert.alert("Couldn't sign in", (e as Error).message);
    }
  }

  return (
    <View style={[styles.root, { backgroundColor: c.canvas, paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.md }]}>
      <View style={{ gap: space.lg }}>
        <Text style={[styles.brand, { color: c.accent }]}>MendPace</Text>
        <Title style={{ fontSize: 34, lineHeight: 40 }}>Your PT’s exercises, guided out loud.</Title>
        <View style={{ gap: space.md }}>
          {STEPS.map((t, i) => (
            <View key={t} style={styles.step}>
              <View style={[styles.num, { backgroundColor: c.accentSubtle }]}>
                <Text style={{ color: c.accent, fontWeight: '700', fontSize: 17 }}>{i + 1}</Text>
              </View>
              <Body style={{ flex: 1 }}>{t}</Body>
            </View>
          ))}
        </View>
      </View>
      <View style={{ gap: space.sm }}>
        <Button title="Scan my exercise sheet" onPress={() => router.push('/camera')} />
        <Body muted style={{ textAlign: 'center', fontSize: 15 }}>
          No account needed to start.
        </Body>
        <View style={styles.links}>
          <Button title={devToken ? 'I already have an account (test)' : 'I already have an account'} kind="plain" onPress={haveAccount} />
          <Button title="I’m a PT" kind="plain" onPress={() => Alert.alert('Coming later', 'The free therapist mode isn’t in this test build yet.')} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: space.lg, justifyContent: 'space-between' },
  brand: { fontSize: 17, fontWeight: '700', letterSpacing: 0.3 },
  step: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  num: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  links: { flexDirection: 'row', justifyContent: 'center' },
});
