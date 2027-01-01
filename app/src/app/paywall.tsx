// Shown before the second session (the first one is free). Monthly with a 7-day trial, or the one-time Recovery Pass.
// Opened from Settings with a trial or Monthly running, it offers the pass only.
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, View } from 'react-native';

import { GoogleButton } from '@/components/google-button';
import { Badge, Body, Bullet, Button, Notice, Screen, Title } from '@/components/ui';
import { billingNote, currentAccess, stillBilling, type Access } from '@/lib/access';
import { plural } from '@/lib/plan';
import { scheduleTrialReminder, trialReminderDay } from '@/lib/reminders';
import { buy, identify, loadProducts, openSubscriptions, restore, testMode, type Product } from '@/lib/purchases';
import { googleSession } from '@/lib/google';
import { hasAccount, useStore } from '@/lib/store';
import { ANDROID, STORE, STORE_ACCOUNT, STORE_SUBSCRIPTIONS, DEVICE, DEVICE_NAME, radius, space, usePalette } from '@/theme';

export default function Paywall() {
  const { then } = useLocalSearchParams<{ then?: string }>();
  const c = usePalette();
  const { access: saved, session, setAccess, signIn } = useStore();
  const now = currentAccess(saved, testMode);
  // What they had when the page opened: buying changes `now` before the confirmation shows.
  const [switching] = useState(now.kind === 'trial' || now.kind === 'monthly');
  const billing = stillBilling(now);
  const [products, setProducts] = useState<Product[]>([]);
  const [load, setLoad] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [held, setHeld] = useState<'waiting' | 'unconfirmed' | null>(null);
  const [pick, setPick] = useState<Product['id']>('monthly');
  const [busy, setBusy] = useState(false);
  const [reminded, setReminded] = useState<boolean | null>(null);
  const [bought, setBought] = useState<{ p: Product; access: Exclude<Access, { kind: 'none' }> } | null>(null);

  const getPlans = useCallback(
    () =>
      loadProducts().then(
        (all) => {
          const list = switching ? all.filter((p) => p.id === 'pass') : all;
          setProducts(list);
          setLoad(list.length ? 'ready' : 'failed');
        },
        () => setLoad('failed'),
      ),
    [switching],
  );
  useEffect(() => {
    getPlans();
  }, [getPlans]);

  const chosen = products.find((p) => p.id === pick) ?? products[0];
  // Google can't look up a pass again after a reinstall or on a new phone, as it can a subscription. Only the account keeps it.
  const passNeedsAccount = ANDROID && !testMode && chosen?.id === 'pass';
  const signInFirst = passNeedsAccount && !hasAccount(session);

  async function google() {
    setBusy(true);
    const s = await googleSession();
    if (s) await signIn(s);
    setBusy(false);
  }

  async function purchase() {
    if (!chosen) return;
    setBusy(true);
    try {
      if (passNeedsAccount && session) {
        // Also catches a pass this account already has, before it's paid for twice.
        const mine = await identify(session.userId);
        if (mine?.kind === 'pass') {
          await setAccess(mine);
          Alert.alert('You already have a Recovery Pass', 'It’s on your account, and guided sessions are open. You haven’t been charged.');
          return router.back();
        }
      }
      const result = await buy(chosen, now);
      if (result.status === 'cancelled') return;
      if (result.status !== 'active') return setHeld(result.status);
      const { access } = result;
      if (access.kind === 'none') return;
      await setAccess(access);
      if (access.kind === 'trial' && access.until) setReminded(await scheduleTrialReminder(new Date(access.until), chosen.price).catch(() => false));
      setBought({ p: chosen, access });
    } catch {
      Alert.alert('That didn’t go through', `Check your connection and try again. If ${STORE} did charge you, tap Restore purchase.`);
    } finally {
      setBusy(false);
    }
  }

  async function restorePurchase() {
    setBusy(true);
    try {
      const access = await restore();
      if (access.kind === 'none') return Alert.alert('Nothing to restore', `No active MendPace purchase was found for this ${STORE_ACCOUNT}.`);
      await setAccess(access);
      if (switching && access.kind !== 'pass') return Alert.alert('No Recovery Pass found', 'Your current plan is still active.');
      router.back();
    } catch {
      Alert.alert('Couldn’t check your purchases', 'Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  // A purchase that was waiting can be approved while this screen is open.
  const arrived = now.kind !== 'none' && (chosen?.id !== 'pass' || now.kind === 'pass') ? now : null;
  const started = bought ?? (held && chosen && arrived ? { p: chosen, access: arrived } : null);

  const lateTrial = !bought && started?.access.kind === 'trial' ? started.access.until : null;
  const latePrice = started?.p.price;
  useEffect(() => {
    if (lateTrial && latePrice) scheduleTrialReminder(new Date(lateTrial), latePrice).then(setReminded, () => setReminded(false));
  }, [lateTrial, latePrice]);

  // P15c · Purchase confirmed.
  if (started) {
    const { kind, until } = started.access;
    // From the live status, so the note goes away when they cancel and come back.
    const other = kind === 'pass' ? billing : null;
    const day = (d: Date) => d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    const ends = until ? new Date(until) : null;
    const remind = ends && trialReminderDay(ends);
    return (
      <Screen
        bare
        footer={
          <Button
            title={then === 'session' ? 'Start session' : 'Done'}
            onPress={() => {
              router.back();
              if (then === 'session') router.push('/session');
            }}
          />
        }>
        <Body muted style={{ fontWeight: '700', letterSpacing: 0.5, marginTop: space.xl }}>
          YOU’RE ALL SET
        </Body>
        <Title>{kind === 'trial' ? 'Your free week has started' : kind === 'pass' ? 'Your Recovery Pass has started' : 'Your monthly plan is active'}</Title>
        <Body>{switching ? 'Your plan and history stay as they are.' : 'Session 2 is ready whenever you are.'}</Body>
        {kind === 'trial' && ends ? (
          <Notice title="What happens next">
            {remind && remind.getTime() > new Date(started.access.since).getTime() && reminded !== null ? (
              <Bullet>{reminded ? `We’ll remind you on ${day(remind)}.` : 'Notifications are off for MendPace, so we can’t send you a reminder.'}</Bullet>
            ) : null}
            <Bullet>
              {started.p.price} starts {day(ends)}, unless you cancel before then.
            </Bullet>
          </Notice>
        ) : (
          <Body muted>
            {kind === 'pass'
              ? `Guided sessions until ${ends?.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}. It doesn’t renew.`
              : 'It renews every month until you cancel.'}
          </Body>
        )}
        {other ? (
          <>
            <Notice title="Your other plan is still on" kind="warn">
              {billingNote(other, STORE_SUBSCRIPTIONS)}
            </Notice>
            <Button title="Manage or cancel" kind="secondary" onPress={openSubscriptions} />
          </>
        ) : null}
        {testMode ? <Notice title="Test build">This purchase was pretend. No money moved.</Notice> : null}
      </Screen>
    );
  }

  return (
    <Screen
      bare
      footer={
        <>
          {load === 'failed' ? (
            <Button
              title="Try again"
              onPress={() => {
                setLoad('loading');
                getPlans();
              }}
            />
          ) : held ? null : signInFirst ? (
            <>
              <Body muted style={{ fontSize: 15 }}>
                Sign in first, so you keep your pass if you reinstall MendPace or change phones. Your plan, sessions and pain scores are then saved
                on MendPace’s server too. You can delete them in Settings.
              </Body>
              <GoogleButton onPress={google} busy={busy} />
            </>
          ) : (
            <Button
              title={
                !chosen
                  ? 'Loading plans'
                  : chosen.trialDays
                    ? `Start ${chosen.trialDays}-day free trial`
                    : `${chosen.id === 'pass' ? 'Buy' : 'Subscribe'} for ${chosen.price}`
              }
              onPress={purchase}
              busy={busy}
              disabled={!chosen}
            />
          )}
          <Button title="Not now" kind="plain" onPress={() => router.back()} />
          <Button title="Restore purchase" kind="plain" onPress={restorePurchase} disabled={busy} />
        </>
      }>
      <Body muted style={{ fontWeight: '700', letterSpacing: 0.5 }}>
        {switching ? 'CHANGE YOUR PLAN' : 'BEFORE SESSION 2'}
      </Body>
      <Title>{switching ? 'Switch to the Recovery Pass' : 'Keep going with MendPace'}</Title>
      <Body>
        {switching
          ? 'One payment for 6 months of guided sessions, starting today.'
          : 'Your first guided session was free. Pick a plan to keep getting every guided session and reminders.'}
      </Body>
      {/* Above the price, so it's seen before Buy also with large text. */}
      {switching && billing ? (
        <Notice title="This doesn’t cancel your other plan" kind="warn">
          {billingNote(billing, STORE_SUBSCRIPTIONS)}
        </Notice>
      ) : null}
      {load === 'loading' ? <ActivityIndicator accessibilityLabel="Loading plans" color={c.accent} style={{ marginVertical: space.xl }} /> : null}
      {load === 'failed' ? (
        <Notice title="We couldn’t load the plans" kind="warn" announce>
          {`You haven’t been charged. Check your connection and tap Try again. Your plan and history are safe on this ${DEVICE}.`}
        </Notice>
      ) : null}
      {held === 'waiting' ? (
        <Notice title="Waiting for approval" announce>
          {switching
            ? `${STORE} is waiting for this purchase to be approved. Your current plan stays as it is until then.`
            : `${STORE} is waiting for this purchase to be approved. Your sessions unlock as soon as it is.`}
        </Notice>
      ) : null}
      {held === 'unconfirmed' ? (
        <Notice title="Your purchase isn’t showing yet" kind="warn" announce>
          {STORE} accepted it, but we can’t see it yet. Wait a minute, then tap Restore purchase. Restoring never charges you.
        </Notice>
      ) : null}
      {(held ? [] : products).map((p) => {
        const on = p.id === chosen?.id;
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
                {p.trialDays ? <Badge label={`${plural(p.trialDays, 'day')} free`} kind="ok" /> : null}
              </View>
              <Body>{p.price}</Body>
              <Body muted style={{ fontSize: 15 }}>
                {p.detail}
              </Body>
            </View>
          </Pressable>
        );
      })}
      {switching && billing ? <Button title="Manage or cancel" kind="secondary" onPress={openSubscriptions} /> : null}
      {!held && chosen?.trialDays ? (
        <Body muted style={{ fontSize: 15 }}>
          We’ll remind you 2 days before the free week ends. Cancel any time in Settings.
        </Body>
      ) : null}
      <Body muted style={{ fontSize: 15 }}>
        {switching ? 'Not now changes nothing.' : `Not now keeps your plan and history on this ${DEVICE}. Only guided sessions pause.`}
      </Body>
      {testMode ? (
        <Notice title="Test build">This purchase is pretend. No money moves and nothing is sent to {STORE}.</Notice>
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
