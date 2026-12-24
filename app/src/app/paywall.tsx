// Shown before the second session (the first one is free). Monthly with a 7-day trial, or the one-time Recovery Pass.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, View } from 'react-native';

import { Badge, Body, Bullet, Button, Notice, Screen, Title } from '@/components/ui';
import { scheduleTrialReminder } from '@/lib/reminders';
import { buy, loadProducts, restore, testMode, type Product } from '@/lib/purchases';
import { useStore } from '@/lib/store';
import { ANDROID, DEVICE, DEVICE_NAME, radius, space, usePalette } from '@/theme';

export default function Paywall() {
  const { then } = useLocalSearchParams<{ then?: string }>();
  const c = usePalette();
  const { grant } = useStore();
  const [products, setProducts] = useState<Product[]>([]);
  const [pick, setPick] = useState<Product['id']>('monthly');
  const [busy, setBusy] = useState(false);
  const [started, setStarted] = useState<{ p: Product; at: number } | null>(null);

  useEffect(() => {
    loadProducts()
      .then(setProducts)
      .catch(() => Alert.alert("Couldn't load plans", 'Check your connection and try again.'));
  }, []);

  const chosen = products.find((p) => p.id === pick);

  async function purchase() {
    if (!chosen) return;
    setBusy(true);
    try {
      if (!(await buy(chosen))) return;
      await grant(chosen.id === 'pass' ? 'pass' : chosen.trialDays ? 'trial' : 'monthly', testMode);
      const at = Date.now();
      if (chosen.trialDays) await scheduleTrialReminder(at, chosen.trialDays, chosen.price).catch(() => false);
      setStarted({ p: chosen, at });
    } catch (e) {
      Alert.alert('Purchase failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // P15c · Purchase confirmed.
  if (started) {
    const day = (n: number) => new Date(started.at + n * 86400000).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    const trial = started.p.trialDays ?? 0;
    return (
      <Screen
        bare
        footer={
          <Button
            title={then === 'session' ? 'Start session 2' : 'Done'}
            onPress={() => {
              router.back();
              if (then === 'session') router.push('/session');
            }}
          />
        }>
        <Body muted style={{ fontWeight: '700', letterSpacing: 0.5, marginTop: space.xl }}>
          YOU’RE ALL SET
        </Body>
        <Title>{trial ? 'Your free week has started' : 'Your Recovery Pass is active'}</Title>
        <Body>Session 2 is ready whenever you are.</Body>
        {trial ? (
          <Notice title="What happens next">
            <Bullet>We’ll remind you on {day(trial - 2)}.</Bullet>
            <Bullet>
              {started.p.price} starts {day(trial)}, unless you cancel before then.
            </Bullet>
          </Notice>
        ) : (
          <Body muted>Guided sessions for 6 months. It doesn’t renew.</Body>
        )}
        {testMode ? <Notice title="Test build">This purchase was pretend. No money moved.</Notice> : null}
      </Screen>
    );
  }

  return (
    <Screen
      bare
      footer={
        <>
          <Button
            title={chosen?.trialDays ? `Start ${chosen.trialDays}-day free trial` : `Buy for ${chosen?.price ?? ''}`}
            onPress={purchase}
            busy={busy}
            disabled={!chosen}
          />
          <Button title="Not now" kind="plain" onPress={() => router.back()} />
          <Button
            title="Restore purchase"
            kind="plain"
            onPress={async () => {
              if (await restore().catch(() => false)) {
                await grant('monthly', false);
                router.back();
              } else Alert.alert('Nothing to restore');
            }}
          />
        </>
      }>
      <Body muted style={{ fontWeight: '700', letterSpacing: 0.5 }}>
        BEFORE SESSION 2
      </Body>
      <Title>Keep going with MendPace</Title>
      <Body>Your first guided session was free. Pick a plan to keep getting every guided session and reminders.</Body>
      {products.map((p) => {
        const on = p.id === pick;
        return (
          <Pressable
            key={p.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => setPick(p.id)}
            style={[styles.option, { borderColor: on ? c.accent : c.border, backgroundColor: c.surface, borderWidth: on ? 2 : 1 }]}>
            <View style={{ flex: 1, gap: 4 }}>
              <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
                <Body style={{ fontWeight: '700' }}>{p.title}</Body>
                {p.trialDays ? <Badge label={`${p.trialDays} days free`} kind="ok" /> : null}
              </View>
              <Body>{p.price}</Body>
              <Body muted style={{ fontSize: 15 }}>
                {p.detail}
              </Body>
            </View>
          </Pressable>
        );
      })}
      {chosen?.trialDays ? (
        <Body muted style={{ fontSize: 15 }}>
          We’ll remind you 2 days before the free week ends. Cancel any time in Settings.
        </Body>
      ) : null}
      <Body muted style={{ fontSize: 15 }}>
        Not now keeps your plan and history on this {DEVICE}. Only guided sessions pause.
      </Body>
      {testMode ? (
        <Notice title="Test build">This purchase is pretend. No money moves and nothing is sent to {ANDROID ? 'Google' : 'Apple'}.</Notice>
      ) : (
        <Body muted style={{ fontSize: 13 }}>
          {ANDROID
            ? 'Payment is charged to your Google Play account. The monthly plan renews unless you cancel before the period ends, in Google Play under Subscriptions.'
            : `Payment is charged to your Apple ID. The monthly plan renews unless you cancel at least 24 hours before the period ends, in your ${DEVICE_NAME}’s Settings.`}
        </Body>
      )}
      <View style={{ flexDirection: 'row', gap: space.md }}>
        {/* Apple's standard terms only cover the App Store. Google Play needs MendPace's own, not written yet. */}
        {ANDROID ? null : (
          <Button title="Terms of Use" kind="plain" onPress={() => Linking.openURL('https://www.apple.com/legal/internet-services/itunes/dev/stdeula/')} />
        )}
        <Button title="Privacy" kind="plain" onPress={() => Linking.openURL('https://mendpace.com/privacy')} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  option: { borderRadius: radius.md, padding: space.md, flexDirection: 'row', borderCurve: 'continuous' },
});
