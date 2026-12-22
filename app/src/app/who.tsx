// First run, right after sign-in: who demonstrates the exercises. Changeable later in Settings.
import { router } from 'expo-router';

import { Body, Button, Screen, Title } from '@/components/ui';
import { WhoPicker } from '@/components/who-picker';
import { useStore } from '@/lib/store';
import { space } from '@/theme';

export default function Who() {
  const { setPrefs } = useStore();
  return (
    <Screen
      footer={
        <Button
          title="Continue"
          onPress={async () => {
            await setPrefs({ whoDone: true });
            router.replace('/');
            router.push('/scan');
          }}
        />
      }>
      <Title style={{ marginTop: space.lg }}>Who should demonstrate the exercises?</Title>
      <WhoPicker />
      <Body muted>You can change this later in Settings.</Body>
    </Screen>
  );
}
