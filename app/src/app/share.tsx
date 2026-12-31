// P14 · Share progress with your PT. Optional. In the test build nothing is sent yet.
import { router } from 'expo-router';
import { useState } from 'react';
import { TextInput } from 'react-native';

import { Body, Bullet, Button, Card, Heading, Notice, Screen, Title } from '@/components/ui';
import { useStore } from '@/lib/store';
import { DEVICE, radius, space, usePalette } from '@/theme';

export default function Share() {
  const c = usePalette();
  const { plan, setPrefs } = useStore();
  const [email, setEmail] = useState('');
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
  const pt = plan?.therapistName ?? 'your PT';
  const from = [plan?.therapistName, plan?.clinicName].filter(Boolean).join(' · ');

  async function done(save: boolean) {
    await setPrefs({ shareAsked: true, shareEmail: save && valid ? email.trim() : null });
    router.dismissTo('/');
  }

  return (
    <Screen
      footer={
        <>
          <Button title="Share with my PT" onPress={() => done(true)} disabled={!valid} />
          <Button title="Later" kind="plain" onPress={() => done(false)} />
        </>
      }>
      <Title>Share progress with your PT?</Title>
      {from ? <Body muted>{from}, from your sheet</Body> : null}
      <Card>
        <Heading>{pt === 'your PT' ? 'Your PT' : pt.split(',')[0]} would see</Heading>
        <Bullet>Sessions done each day</Bullet>
        <Bullet>Your pain scores</Bullet>
      </Card>
      <Body muted>Never your photos, contacts or anything else. Stop sharing any time in Settings.</Body>
      <TextInput
        value={email}
        onChangeText={setEmail}
        placeholder="Your PT’s email"
        accessibilityLabel="Your PT’s email"
        placeholderTextColor={c.text2}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="off"
        style={{ borderWidth: 1, borderColor: c.border, borderRadius: radius.md, padding: space.md, fontSize: 17, color: c.text, backgroundColor: c.surface }}
      />
      <Notice title="Test build">{`Reports aren’t sent yet. The email is only saved on this ${DEVICE}.`}</Notice>
    </Screen>
  );
}
