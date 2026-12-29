// Today: how many sessions are left today and what's in them. With no plan yet, the one thing to do is scan a sheet.
import { Redirect, router } from 'expo-router';
import { View } from 'react-native';

import { Thumb } from '@/components/demo';
import { Badge, Body, Button, Card, Heading, Notice, Screen, Title, Bullet } from '@/components/ui';
import { doseLabel, dueOn, sessionsPerDay, sessionExercises } from '@/lib/plan';
import { useNow } from '@/lib/now';
import { segsOf, sessionMinutes } from '@/lib/pacing';
import { useLibrary } from '@/lib/library';
import { doseAloud } from '@/lib/spoken';
import { needsPaywall, sessionsToday, useStore } from '@/lib/store';
import { space } from '@/theme';

function greeting(name: string | null, now: Date) {
  const h = now.getHours();
  const part = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  return name ? `${part}, ${name}` : part;
}

export default function Today() {
  const store = useStore();
  const lib = useLibrary();
  const now = useNow();
  const { plan, session } = store;
  if (!plan) return <Redirect href="/welcome" />;

  const due = dueOn(plan, now);
  const total = sessionsPerDay(due);
  const done = sessionsToday(store.logs, now);
  const left = Math.max(0, total - done);
  // Same list and timing the session itself will use.
  const next = sessionExercises(due, Math.min(done, Math.max(0, total - 1)), total);
  const minutes = sessionMinutes(next.map((e) => segsOf(e, store.prefs.pace)));

  function start() {
    if (needsPaywall(store)) router.push({ pathname: '/paywall', params: { then: 'session' } });
    else router.push('/session');
  }

  return (
    <Screen tabs>
      <Title style={{ marginTop: space.xl }}>{greeting(session?.name ?? null, now)}</Title>
      {due.length === 0 ? (
        <Notice title="Rest day">Your sheet has no exercises for today.</Notice>
      ) : (
        <Card>
          <Heading>
            {left > 0 ? `Session ${done + 1} of ${total}` : 'All done for today'}
            {left > 0 && store.prefs.times[done] ? ` · ${store.prefs.times[done]}` : ''}
          </Heading>
          <Body muted>
            {left > 0
              ? `${next.length} ${next.length === 1 ? 'exercise' : 'exercises'}, about ${minutes} minutes.`
              : `You finished ${done} ${done === 1 ? 'session' : 'sessions'} today. Nice work.`}
          </Body>
          <Button title={left > 0 ? 'Start session' : 'Do an extra session'} kind={left > 0 ? 'primary' : 'secondary'} onPress={start} />
        </Card>
      )}
      {plan.safetyNotes.length > 0 ? (
        <Notice title="From your PT" kind="warn">
          {plan.safetyNotes.map((n) => (
            <Bullet key={n}>{n}</Bullet>
          ))}
        </Notice>
      ) : null}
      <View style={{ gap: space.sm }}>
        <Heading>{left > 0 ? `Exercises for session ${done + 1}` : 'Today’s exercises'}</Heading>
        {(left > 0 ? next : due).map((e) => (
          <Card key={e.key} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Thumb exercise={lib?.[e.libraryId ?? '']} side={e.side} />
            <View style={{ flex: 1, gap: 2 }}>
              <Body style={{ fontWeight: '600' }}>{lib?.[e.libraryId ?? '']?.name ?? e.sheetName}</Body>
              <Body muted aloud={doseAloud(doseLabel(e) || e.doseAsWritten)}>
                {doseLabel(e) || e.doseAsWritten}
              </Body>
              {!e.libraryId ? <Badge label="No demo yet" kind="warn" /> : null}
            </View>
          </Card>
        ))}
      </View>
    </Screen>
  );
}
