import { router } from 'expo-router';
import { Alert, Linking } from 'react-native';

import { AppearancePicker } from '@/components/appearance-picker';
import { Body, Button, Card, Heading, Notice, Screen, Title } from '@/components/ui';
import { WhoPicker } from '@/components/who-picker';
import { restore, testMode } from '@/lib/purchases';
import { useStore } from '@/lib/store';
import { ANDROID, DEVICE, space } from '@/theme';

const ACCESS: Record<string, string> = {
  none: 'Free first session',
  trial: '7-day free trial',
  monthly: 'Monthly, $7.99',
  pass: 'Recovery Pass',
};

export default function Settings() {
  const { session, access, logs, grant, signOut, resetAll, plan, prefs } = useStore();

  async function doRestore() {
    try {
      if (await restore()) {
        await grant('monthly', false);
        Alert.alert('Purchases restored');
      } else Alert.alert('Nothing to restore', `No MendPace purchase was found for this ${ANDROID ? 'Google account' : 'Apple ID'}.`);
    } catch (e) {
      Alert.alert("Couldn't restore", (e as Error).message);
    }
  }

  function startOver() {
    Alert.alert('Start over as a new customer?', `This erases your plan, sessions and test purchase on this ${DEVICE} and signs you out.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Erase and start over',
        style: 'destructive',
        onPress: async () => {
          await resetAll();
          router.replace('/welcome');
        },
      },
    ]);
  }

  return (
    <Screen tabs>
      <Title style={{ marginTop: space.xl }}>Settings</Title>
      <Card>
        <Heading>Account</Heading>
        <Body muted>
          {session?.kind === 'dev'
            ? ANDROID
              ? 'Test account (emulator only).'
              : 'Test account (Mac simulator only).'
            : session?.kind === 'apple'
              ? `Signed in with Apple${session?.name ? ` as ${session.name}` : ''}.`
              : `No account yet. Your plan is on this ${DEVICE} only.`}
        </Body>
        {session?.kind !== 'apple' && session?.kind !== 'dev' ? (
          <Button title="Save my plan with an account" kind="secondary" onPress={() => router.push({ pathname: '/save-plan', params: { from: 'settings' } })} />
        ) : null}
        <Body muted>
          {logs.length} {logs.length === 1 ? 'session' : 'sessions'} so far
          {logs.length ? ` · ${logs.reduce((n, l) => n + l.done, 0)} of ${logs.reduce((n, l) => n + l.done + (l.started ?? 0) + l.skipped, 0)} exercises done` : ''}.
        </Body>
      </Card>
      <Card>
        <Heading>Who demonstrates</Heading>
        <WhoPicker />
      </Card>
      <Card>
        <Heading>Appearance</Heading>
        <Body muted>System matches your {DEVICE}’s light or dark setting.</Body>
        <AppearancePicker />
      </Card>
      {plan ? (
        <Card>
          <Heading>Your day</Heading>
          <Body muted>{prefs.times.length ? `${prefs.times.join(', ')}. Reminders ${prefs.reminders ? 'on' : 'off'}.` : 'Session times and reminders.'}</Body>
          <Button title="Change times" kind="secondary" onPress={() => router.push('/day')} />
        </Card>
      ) : null}
      <Card>
        <Heading>Subscription</Heading>
        <Body>{ACCESS[access.kind]}</Body>
        {access.kind === 'trial' ? (
          <Body muted>
            Free until {new Date(new Date(access.since).getTime() + 7 * 86400000).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}, then $7.99
            a month.
          </Body>
        ) : null}
        {access.kind === 'trial' || access.kind === 'monthly' ? (
          <Button
            title="Manage or cancel"
            kind="secondary"
            onPress={() =>
              testMode
                ? Alert.alert('Test build', `In the real app this opens your ${ANDROID ? 'Google Play' : 'Apple'} subscriptions, where you can cancel.`)
                : Linking.openURL(
                    ANDROID
                      ? 'https://play.google.com/store/account/subscriptions?package=app.mendpace.patient'
                      : 'https://apps.apple.com/account/subscriptions',
                  )
            }
          />
        ) : null}
        {access.kind === 'none' ? <Button title="See plans" kind="secondary" onPress={() => router.push('/paywall')} /> : null}
        <Button title="Restore purchases" kind="plain" onPress={doRestore} />
      </Card>
      {testMode ? <Notice title="Test build">Purchases here are pretend until the {ANDROID ? 'Google Play' : 'App Store'} plans are set up. No money moves.</Notice> : null}
      <Card>
        <Heading>Testing</Heading>
        <Body muted>Go back to the very first screen, like someone who just downloaded the app.</Body>
        <Button title="Erase and start over" kind="secondary" onPress={startOver} />
        {session?.kind === 'apple' || session?.kind === 'dev' ? (
          <Button
            title="Sign out"
            kind="plain"
            onPress={async () => {
              await signOut();
              router.replace('/welcome');
            }}
          />
        ) : null}
      </Card>
    </Screen>
  );
}
