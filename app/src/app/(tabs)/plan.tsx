// My plan: every exercise on the sheet, as the PT wrote it, plus the other instructions. Tap one for its demo.
import { Link, router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Thumb } from '@/components/demo';
import { Badge, Body, Button, Card, Notice, Screen, Title, Bullet } from '@/components/ui';
import { useLibrary } from '@/lib/library';
import { doseLabel } from '@/lib/plan';
import { doseAloud } from '@/lib/spoken';
import { useStore } from '@/lib/store';
import { space } from '@/theme';

const DAY: Record<string, string> = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };

export default function MyPlan() {
  const { plan } = useStore();
  const lib = useLibrary();
  if (!plan) {
    return (
      <Screen tabs>
        <Title style={{ marginTop: space.xl }}>My plan</Title>
        <Body muted>No plan yet. Scan the sheet your physical therapist gave you.</Body>
        <Button title="Scan my sheet" onPress={() => router.push('/scan')} />
      </Screen>
    );
  }
  return (
    <Screen tabs>
      <Title style={{ marginTop: space.xl }}>My plan</Title>
      <Body muted>From the sheet you scanned on {new Date(plan.savedAt).toLocaleDateString()}.</Body>
      <Button title="Scan an updated sheet" kind="secondary" onPress={() => router.push('/scan')} />
      {plan.exercises.map((e) => {
        const ex = lib?.[e.libraryId ?? ''];
        const when = [
          e.timesPerDay ? `${e.timesPerDay}× a day` : null,
          e.days?.length ? e.days.map((d) => DAY[d]).join(', ') : null,
          e.everyOtherDay ? 'every other day' : null,
        ]
          .filter(Boolean)
          .join(' · ');
        const card = (
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <Thumb exercise={ex} side={e.side} size={96} />
              <Body style={{ fontWeight: '600', flex: 1 }}>{ex?.name ?? e.sheetName}</Body>
            </View>
            {ex && ex.name.toLowerCase() !== e.sheetName.toLowerCase() ? <Body muted>On your sheet: “{e.sheetName}”</Body> : null}
            <Body aloud={doseAloud(doseLabel(e) || e.doseAsWritten)}>{doseLabel(e) || e.doseAsWritten}</Body>
            {when ? (
              <Body muted aloud={doseAloud(when)}>
                {when}
              </Body>
            ) : null}
            {e.notes ? <Body muted>{e.notes}</Body> : null}
            {!ex ? <Badge label="Not in our demo library yet. Follow your sheet." kind="warn" /> : null}
          </Card>
        );
        return ex ? (
          <Link key={e.key} href={{ pathname: '/exercise/[id]', params: { id: ex.id } }} asChild>
            <Pressable accessibilityRole="button" accessibilityHint="Shows the demo and the steps">
              {card}
            </Pressable>
          </Link>
        ) : (
          <View key={e.key}>{card}</View>
        );
      })}
      {plan.otherNotes.length ? (
        <Notice title="Also on your sheet">
          {plan.otherNotes.map((n) => (
            <Bullet key={n}>{n}</Bullet>
          ))}
        </Notice>
      ) : null}
      {plan.aftercareNotes?.length ? (
        <Notice title="After each session">
          {plan.aftercareNotes.map((n) => (
            <Bullet key={n}>{n}</Bullet>
          ))}
        </Notice>
      ) : null}
      {plan.safetyNotes.length ? (
        <Notice title="Precautions" kind="warn">
          {plan.safetyNotes.map((n) => (
            <Bullet key={n}>{n}</Bullet>
          ))}
        </Notice>
      ) : null}
      <View style={{ height: space.lg }} />
    </Screen>
  );
}
