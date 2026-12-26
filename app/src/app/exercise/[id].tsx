import { Stack, useLocalSearchParams } from 'expo-router';

import { Demo } from '@/components/demo';
import { Body, Bullet, Card, Heading, Screen, Title } from '@/components/ui';
import { useLibrary } from '@/lib/library';
import { doseLabel } from '@/lib/plan';
import { doseAloud, forSide } from '@/lib/spoken';
import { useStore } from '@/lib/store';
import { useLayout } from '@/theme';

export default function ExerciseDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const lib = useLibrary();
  const { plan } = useStore();
  const { wide } = useLayout();
  const mine = plan?.exercises.find((e) => e.libraryId === id);
  const ex = forSide(lib?.[id], mine?.side);
  if (!ex)
    return (
      <Screen>
        <Body muted>Loading…</Body>
      </Screen>
    );
  return (
    <Screen>
      <Stack.Screen options={{ title: ex.name }} />
      <Demo exercise={ex} side={mine?.side} height={wide ? undefined : 280} />
      <Title>{ex.name}</Title>
      {mine ? (
        <Card>
          <Heading>Your dose</Heading>
          <Body aloud={doseAloud(doseLabel(mine) || mine.doseAsWritten)}>{doseLabel(mine) || mine.doseAsWritten}</Body>
          <Body muted>As written: {mine.doseAsWritten}</Body>
        </Card>
      ) : null}
      <Card>
        <Heading>How to do it</Heading>
        <Body muted>{ex.setup}</Body>
        {ex.steps.map((s, i) => (
          <Bullet key={s} marker={`${i + 1}.`}>
            {s}
          </Bullet>
        ))}
      </Card>
    </Screen>
  );
}
