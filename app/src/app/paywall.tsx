// Shown before the second session (the first one is free). Monthly with a 7-day trial, or the one-time Recovery Pass.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { Badge, Body, Button, Notice, Screen, Title } from '@/components/ui';
import { buy, loadProducts, restore, testMode, type Product } from '@/lib/purchases';
import { useStore } from '@/lib/store';
import { radius, space, usePalette } from '@/theme';

export default function Paywall() {
  const { then } = useLocalSearchParams<{ then?: string }>();
  const c = usePalette();
  const { grant } = useStore();
  const [products, setProducts] = useState<Product[]>([]);
  const [pick, setPick] = useState<Product['id']>('monthly');
  const [busy, setBusy] = useState(false);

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
      router.back();
      if (then === 'session') router.push('/session');
    } catch (e) {
      Alert.alert('Purchase failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      footer={
        <>
          <Button
            title={chosen?.trialDays ? `Start ${chosen.trialDays}-day free trial` : `Buy for ${chosen?.price ?? ''}`}
            onPress={purchase}
            busy={busy}
            disabled={!chosen}
          />
          <Button
            title="Restore purchases"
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
      <Title>Keep your recovery on pace</Title>
      <Body muted>
        You finished your first session. Choose a plan to keep going with paced sessions, demos for every exercise and
        plan updates when your PT changes your sheet.
      </Body>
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
      {testMode ? (
        <Notice title="Test build">This purchase is pretend. No money moves and nothing is sent to Apple.</Notice>
      ) : (
        <Body muted style={{ fontSize: 13 }}>
          Payment is charged to your Apple ID. The monthly plan renews unless you cancel at least 24 hours before the
          period ends, in your iPhone’s Settings.
        </Body>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  option: { borderRadius: radius.md, padding: space.md, flexDirection: 'row', borderCurve: 'continuous' },
});
