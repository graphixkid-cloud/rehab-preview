// P08 · Choose demonstrator and voice. Changeable later in Settings.
import { router } from 'expo-router';
import { Switch, View } from 'react-native';

import { Body, Button, Card, Screen, Title } from '@/components/ui';
import { WhoPicker } from '@/components/who-picker';
import { useStore } from '@/lib/store';
import { ANDROID, space, usePalette } from '@/theme';

export default function Setup() {
  const c = usePalette();
  const { prefs, setPrefs } = useStore();
  return (
    <Screen
      footer={
        <Button
          title="Continue"
          onPress={async () => {
            await setPrefs({ whoDone: true });
            router.replace('/session');
          }}
        />
      }>
      <Title>Who should show you the moves?</Title>
      <Body muted>Pick the person most like you. You can change this in Settings.</Body>
      <WhoPicker />
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <View style={{ flex: 1 }}>
            <Body style={{ fontWeight: '600' }}>Voice guide</Body>
            <Body muted>Counts reps, holds and rests out loud</Body>
          </View>
          <Switch value={prefs.voice} onValueChange={(v) => setPrefs({ voice: v })} trackColor={{ true: c.accent }} thumbColor={ANDROID ? '#fff' : undefined} accessibilityLabel="Voice guide" />
        </View>
      </Card>
    </Screen>
  );
}
