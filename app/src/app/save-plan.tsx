// P12 · Save your plan (after the first session), and E07 if they skip the account.
import * as AppleAuthentication from 'expo-apple-authentication';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, useColorScheme, View } from 'react-native';

import { GoogleButton } from '@/components/google-button';
import { Body, Bullet, Button, Notice, Screen, Title } from '@/components/ui';
import { startSession } from '@/lib/api';
import { useBack } from '@/lib/back';
import { googleSession } from '@/lib/google';
import { useStore } from '@/lib/store';
import { ANDROID, DEVICE, space, useLayout } from '@/theme';

export default function SavePlan() {
  const dark = useColorScheme() === 'dark';
  const { windowed } = useLayout();
  const { signIn, setPrefs } = useStore();
  const [skipped, setSkipped] = useState(false);
  const [busy, setBusy] = useState(false);
  const devToken = __DEV__ ? process.env.EXPO_PUBLIC_DEV_TOKEN : undefined;

  const { again, from } = useLocalSearchParams<{ again?: string; from?: string }>();
  async function next() {
    if (from === 'settings') return router.back();
    if (again) {
      await setPrefs({ accountAskedAgain: true });
      return router.dismissTo('/');
    }
    await setPrefs({ accountAsked: true });
    router.replace({ pathname: '/day', params: { first: '1' } });
  }

  async function apple() {
    try {
      const cred = await AppleAuthentication.signInAsync({ requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME] });
      if (!cred.identityToken) return;
      const s = await startSession(cred.identityToken);
      await signIn({ token: s.token, expiresAt: s.expiresAt, userId: cred.user, name: cred.fullName?.givenName ?? null, kind: 'apple' });
      await next();
    } catch (e) {
      if ((e as { code?: string }).code !== 'ERR_REQUEST_CANCELED') Alert.alert("Couldn't sign in", (e as Error).message);
    }
  }

  async function google() {
    setBusy(true);
    const s = await googleSession();
    setBusy(false);
    if (!s) return;
    await signIn(s);
    await next();
  }

  // Android's back button: the same as Not now, then Continue.
  useBack(() => {
    if (skipped) next();
    else if (from === 'settings') return false;
    else setSkipped(true);
    return true;
  });

  async function testAccount() {
    await signIn({ token: devToken!, expiresAt: Math.floor(Date.now() / 1000) + 30 * 86400, userId: 'dev', name: 'Rick', kind: 'dev' });
    await next();
  }

  if (skipped) {
    return (
      <Screen bare footer={<Button title="Continue" onPress={next} />}>
        <Title style={{ marginTop: space.xl }}>Your plan is on this {DEVICE} only</Title>
        <Body>That’s fine for now. Without an account, a new or lost {DEVICE} means scanning your sheet again.</Body>
        <Notice title="WITHOUT AN ACCOUNT" kind="warn">
          <Bullet>No backup of your progress</Bullet>
          <Bullet>Your PT’s report can’t be sent automatically</Bullet>
        </Notice>
        {again ? null : <Body muted>We’ll ask again after session 3.</Body>}
      </Screen>
    );
  }

  return (
    <Screen bare>
      {from === 'settings' ? (
        <Button
          title="Close"
          kind="plain"
          style={{ alignSelf: 'flex-start', paddingHorizontal: 0, marginTop: windowed ? space.lg : 0 }}
          onPress={() => router.back()}
        />
      ) : null}
      <Title style={{ marginTop: from === 'settings' ? 0 : space.xl }}>Keep your plan safe</Title>
      {/* Online backup isn't built yet, so the test build mustn't promise it (ChatGPT/Rick review, 22 Dec). */}
      <Body>
        With an account, a new {DEVICE}, or a lost one, won’t mean starting over, and you can share progress with your PT.{' '}
        {`In this test build you can sign in, but online backup isn’t on yet, so your plan stays on this ${DEVICE} for now.`}
      </Body>
      <View style={{ gap: space.sm, marginTop: space.md }}>
        {ANDROID ? (
          <GoogleButton onPress={google} busy={busy} />
        ) : (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
            buttonStyle={dark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
            cornerRadius={16}
            style={{ height: 54 }}
            onPress={apple}
          />
        )}
        {devToken ? <Button title="Test account (Mac simulator only)" kind="secondary" onPress={testAccount} /> : null}
        <Button
          title="Use my email instead"
          kind="plain"
          onPress={() =>
            Alert.alert(
              'Not in this test build',
              `Email sign-up with a 6-digit code needs an email service, which comes later. Use Continue with ${ANDROID ? 'Google' : 'Apple'}, or Not now.`,
            )
          }
        />
        <Button title="Not now" kind="plain" onPress={() => (from === 'settings' ? router.back() : setSkipped(true))} />
      </View>
    </Screen>
  );
}
