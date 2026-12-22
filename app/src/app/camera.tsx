// P04 · Camera permission: why first, then the phone asks once.
import { router } from 'expo-router';

import { Body, Button, Card, Screen, Title } from '@/components/ui';

export default function CameraIntro() {
  return (
    <Screen
      footer={
        <>
          <Button title="Continue" onPress={() => router.push({ pathname: '/scan', params: { go: 'scan' } })} />
          <Button title="Choose photos I already took" kind="plain" onPress={() => router.push({ pathname: '/scan', params: { go: 'photos' } })} />
        </>
      }>
      <Title>The camera reads your sheet</Title>
      <Body>Hold your phone over each page. The app finds the exercises and the numbers your PT wrote.</Body>
      <Card>
        <Body muted>Photos of your sheet are used only to set up your plan. You choose what, if anything, your PT sees.</Body>
      </Card>
      <Body muted>Next, your phone asks once for camera access.</Body>
    </Screen>
  );
}
