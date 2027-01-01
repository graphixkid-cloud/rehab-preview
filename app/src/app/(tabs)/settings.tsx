import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert } from 'react-native';

import { AppearancePicker } from '@/components/appearance-picker';
import { Body, Button, Card, Heading, Notice, Screen, Title } from '@/components/ui';
import { WhoPicker } from '@/components/who-picker';
import { billingNote, currentAccess, stillBilling, type Access } from '@/lib/access';
import { useNow } from '@/lib/now';
import { plural } from '@/lib/plan';
import { loadProducts, openSubscriptions, restore, testMode } from '@/lib/purchases';
import { hasAccount, useStore } from '@/lib/store';
import { ANDROID, STORE_ACCOUNT, STORE_SUBSCRIPTIONS, DEVICE, space } from '@/theme';

const ACCESS: Record<Access['kind'], string> = { none: 'Free first session', trial: 'Free trial', monthly: 'Monthly plan', pass: 'Recovery Pass' };

/** When the plan renews or ends, in one sentence. */
function accessDetail(a: Access, monthlyPrice: string | null) {
  if (a.kind === 'none') return null;
  // No date to show, or it just passed and the renewal hasn't come through yet.
  if (!a.until || new Date(a.until).getTime() < Date.now()) return monthlyPrice;
  const day = new Date(a.until).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
  if (a.kind === 'pass') return `Guided sessions until ${day}. It doesn’t renew.`;
  if (a.willRenew === false) return `Cancelled. You keep guided sessions until ${day}.`;
  if (a.kind === 'trial') return `Free until ${day}${monthlyPrice ? `, then ${monthlyPrice}` : ''}.`;
  return `${monthlyPrice ? `${monthlyPrice}. ` : ''}Renews on ${day}.`;
}

export default function Settings() {
  const { session, access: saved, logs, setAccess, signOut, deleteAccount, backedUp, resetAll, plan, prefs, setPrefs } = useStore();
  const now = useNow();
  const access = currentAccess(saved, testMode, now.getTime());
  const billing = stillBilling(access);
  const [monthlyPrice, setMonthlyPrice] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      loadProducts().then(
        (list) => setMonthlyPrice(list.find((p) => p.id === 'monthly')?.price ?? null),
        () => {},
      );
    }, []),
  );

  async function doRestore() {
    try {
      const found = await restore();
      if (found.kind === 'none') return Alert.alert('Nothing to restore', `No active MendPace purchase was found for this ${STORE_ACCOUNT}.`);
      await setAccess(found);
      Alert.alert('Purchases restored', `${ACCESS[found.kind]}. ${accessDetail(found, monthlyPrice) ?? ''}`.trim());
    } catch {
      Alert.alert('Couldn’t check your purchases', 'Check your connection and try again.');
    }
  }

  const signedIn = hasAccount(session) || session?.kind === 'dev';

  function askDelete() {
    Alert.alert(
      'Delete your account?',
      `This erases the plan, sessions and pain scores saved with your account, for good. The plan on this ${DEVICE} stays until you erase it.${
        billing ? ` It doesn’t cancel your ${billing.kind === 'trial' ? 'free trial' : 'Monthly plan'}: do that with Manage or cancel first.` : ''
      }`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete account',
          style: 'destructive',
          onPress: () =>
            deleteAccount().then(
              () => Alert.alert('Account deleted', 'What was saved with your account is gone, and you’re signed out.'),
              () => Alert.alert('Couldn’t delete your account', 'Nothing was deleted. Check your connection and try again.'),
            ),
        },
      ],
    );
  }

  function startOver() {
    Alert.alert(
      'Start over as a new customer?',
      `This erases your plan${testMode ? ', sessions and test purchase' : ' and sessions'} on this ${DEVICE} and signs you out.${signedIn ? ' The copy saved with your account stays.' : ''}${testMode ? '' : ` Anything you bought stays with your ${STORE_ACCOUNT}.`}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Erase and start over',
          style: 'destructive',
          onPress: async () => {
            await resetAll();
            router.replace('/welcome');
          },
        },
      ],
    );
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
            : hasAccount(session)
              ? `Signed in with ${session?.kind === 'google' ? 'Google' : 'Apple'}${session?.name ? ` as ${session.name}` : ''}.`
              : `No account yet. Your plan is on this ${DEVICE} only.`}
        </Body>
        {signedIn && plan ? (
          <Body muted>{backedUp ? 'Your plan and sessions are saved with your account.' : 'Not saved with your account yet. MendPace keeps trying while you’re online.'}</Body>
        ) : null}
        {!signedIn ? (
          <Button title="Save my plan with an account" kind="secondary" onPress={() => router.push({ pathname: '/save-plan', params: { from: 'settings' } })} />
        ) : null}
        <Body muted>
          {logs.length} {logs.length === 1 ? 'session' : 'sessions'} so far
          {logs.length
            ? ` · ${logs.reduce((n, l) => n + l.done, 0)} of ${plural(
                logs.reduce((n, l) => n + l.done + (l.started ?? 0) + l.skipped, 0),
                'exercise',
              )} done`
            : ''}
          .
        </Body>
        {signedIn ? <Button title="Delete account" kind="plain" onPress={askDelete} /> : null}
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
      {prefs.shareEmail ? (
        <Card>
          <Heading>Sharing with your PT</Heading>
          <Body muted>{`Set up for ${prefs.shareEmail}. In this test build nothing is sent yet.`}</Body>
          <Button title="Stop sharing" kind="secondary" onPress={() => setPrefs({ shareEmail: null })} />
        </Card>
      ) : null}
      <Card>
        <Heading>Subscription</Heading>
        <Body>{access.kind === 'none' && logs.length ? 'No active plan' : ACCESS[access.kind]}</Body>
        {access.kind === 'none' && logs.length ? <Body muted>Your first guided session was free. Pick a plan to keep getting guided sessions.</Body> : null}
        {accessDetail(access, monthlyPrice) ? <Body muted>{accessDetail(access, monthlyPrice)}</Body> : null}
        {access.kind === 'pass' && billing ? (
          <Notice title="Your other plan is still on" kind="warn">
            {billingNote(billing, STORE_SUBSCRIPTIONS)}
          </Notice>
        ) : null}
        {access.kind === 'trial' || access.kind === 'monthly' || billing ? (
          <Button title="Manage or cancel" kind="secondary" onPress={openSubscriptions} />
        ) : null}
        {access.kind !== 'pass' ? <Button title="See plans" kind="secondary" onPress={() => router.push('/paywall')} /> : null}
        <Button title="Restore purchases" kind="plain" onPress={doRestore} />
      </Card>
      {testMode ? <Notice title="Test build">Purchases here are pretend until the {ANDROID ? 'Google Play' : 'App Store'} plans are set up. No money moves.</Notice> : null}
      <Card>
        <Heading>Testing</Heading>
        <Body muted>Go back to the very first screen, like someone who just downloaded the app.</Body>
        <Button title="Erase and start over" kind="secondary" onPress={startOver} />
        {signedIn ? (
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
