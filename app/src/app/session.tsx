// The session player: pain check, then each exercise with its demo, reps, holds and rests, then a pain check again.
// Pain rule for the test build (not yet signed off by a PT): 7 or more out of 10 means rest and tell your PT.
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Demo } from '@/components/demo';
import { Body, Button, Heading, Notice, Title } from '@/components/ui';
import { useLibrary } from '@/lib/library';
import { doseLabel, dueOn, steps, todayKey } from '@/lib/plan';
import { useStore } from '@/lib/store';
import { radius, space, usePalette } from '@/theme';

const REST_SECONDS = 30;
const PAIN_STOP = 7;

type Phase =
  | { at: 'painBefore' }
  | { at: 'stop' }
  | { at: 'work'; i: number; set: number; side: number; rep: number }
  | { at: 'rest'; i: number; set: number; side: number }
  | { at: 'painAfter' }
  | { at: 'done' };

/** A countdown started from an event handler; calls onEnd once when it reaches zero. */
function useTimer(onEnd: (kind: 'rest' | 'hold') => void) {
  const [timer, setTimer] = useState<{ endsAt: number; kind: 'rest' | 'hold' } | null>(null);
  const [now, setNow] = useState(0);
  const end = useEffectEvent((kind: 'rest' | 'hold') => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setTimer(null);
    onEnd(kind);
  });
  useEffect(() => {
    if (!timer) return;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= timer.endsAt) {
        clearInterval(id);
        end(timer.kind);
      }
    }, 200);
    return () => clearInterval(id);
  }, [timer]);
  const start = (seconds: number, kind: 'rest' | 'hold') => {
    setNow(Date.now());
    setTimer({ endsAt: Date.now() + seconds * 1000, kind });
  };
  const left = timer ? Math.max(0, Math.ceil((timer.endsAt - now) / 1000)) : 0;
  return { left, running: timer?.kind ?? null, start, stop: () => setTimer(null) };
}

function PainScale({ value, onPick }: { value: number | null; onPick(n: number): void }) {
  const c = usePalette();
  return (
    <View style={styles.scale}>
      {Array.from({ length: 11 }, (_, n) => (
        <Pressable
          key={n}
          accessibilityRole="radio"
          accessibilityLabel={`Pain ${n} out of 10`}
          accessibilityState={{ checked: value === n }}
          onPress={() => onPick(n)}
          style={[styles.dot, { backgroundColor: value === n ? (n >= PAIN_STOP ? c.bad : c.accent) : c.surfaceAlt }]}>
          <Text style={{ color: value === n ? c.onAccent : c.text, fontWeight: '600', fontSize: 17 }}>{n}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export default function SessionPlayer() {
  useKeepAwake();
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const lib = useLibrary();
  const { plan, logSession } = useStore();
  const list = useMemo(() => (plan ? dueOn(plan) : []), [plan]);
  const [phase, setPhase] = useState<Phase>({ at: 'painBefore' });
  const [painBefore, setPainBefore] = useState<number | null>(null);
  const [painAfter, setPainAfter] = useState<number | null>(null);
  const [done, setDone] = useState(0);
  const [skipped, setSkipped] = useState(0);

  const cur = phase.at === 'work' || phase.at === 'rest' ? list[phase.i] : undefined;
  const s = cur ? steps(cur) : null;
  const holdFor = s ? s.duration || s.hold : 0;

  const timer = useTimer((kind) => (kind === 'rest' ? nextSet() : repDone()));
  const timing = timer.running === 'hold';
  const left = timer.left;

  function close() {
    if (phase.at === 'done' || phase.at === 'stop' || phase.at === 'painBefore') return router.back();
    Alert.alert('End this session?', "What you've done so far won't be saved.", [
      { text: 'Keep going', style: 'cancel' },
      { text: 'End session', style: 'destructive', onPress: () => router.back() },
    ]);
  }

  function nextExercise(i: number, wasDone: boolean) {
    if (wasDone) setDone((d) => d + 1);
    else setSkipped((n) => n + 1);
    timer.stop();
    if (i + 1 < list.length) setPhase({ at: 'work', i: i + 1, set: 1, side: 1, rep: 0 });
    else setPhase({ at: 'painAfter' });
  }

  function repDone() {
    if (phase.at !== 'work' || !s) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const rep = phase.rep + 1;
    const target = s.duration ? 1 : Math.max(1, s.reps);
    if (rep < target) return setPhase({ ...phase, rep });
    const sides = s.bothSides ? 2 : 1;
    const lastSet = phase.set >= s.sets && phase.side >= sides;
    if (lastSet) return nextExercise(phase.i, true);
    setPhase({ at: 'rest', i: phase.i, set: phase.set, side: phase.side });
    timer.start(REST_SECONDS, 'rest');
  }

  function nextSet() {
    if (phase.at !== 'rest' || !s) return;
    timer.stop();
    const sides = s.bothSides ? 2 : 1;
    if (phase.side < sides) setPhase({ at: 'work', i: phase.i, set: phase.set, side: phase.side + 1, rep: 0 });
    else setPhase({ at: 'work', i: phase.i, set: phase.set + 1, side: 1, rep: 0 });
  }

  async function finish() {
    await logSession({ date: todayKey(), at: new Date().toISOString(), done, skipped, painBefore, painAfter });
    setPhase({ at: 'done' });
  }

  let body: React.ReactNode;
  if (phase.at === 'painBefore') {
    body = (
      <>
        <Title>How’s your pain right now?</Title>
        <Body muted>0 is no pain, 10 is the worst pain you can imagine.</Body>
        <PainScale value={painBefore} onPick={setPainBefore} />
        <View style={{ flex: 1 }} />
        <Button
          title="Start"
          disabled={painBefore == null}
          onPress={() => setPhase(painBefore! >= PAIN_STOP ? { at: 'stop' } : { at: 'work', i: 0, set: 1, side: 1, rep: 0 })}
        />
      </>
    );
  } else if (phase.at === 'stop') {
    body = (
      <>
        <Title>Rest today</Title>
        <Notice title="Your pain is high" kind="bad">
          With pain at {painBefore} out of 10, skip this session and let your physical therapist know. If the pain is
          sudden or severe, call your doctor.
        </Notice>
        <View style={{ flex: 1 }} />
        <Button title="Close" onPress={() => router.back()} />
      </>
    );
  } else if ((phase.at === 'work' || phase.at === 'rest') && cur && s) {
    const ex = lib?.[cur.libraryId ?? ''];
    const sides = s.bothSides ? 2 : 1;
    const target = s.duration ? 1 : Math.max(1, s.reps);
    body = (
      <>
        <Body muted>
          Exercise {phase.i + 1} of {list.length}
        </Body>
        <Demo exercise={ex} height={260} />
        <Title style={{ fontSize: 26 }}>{ex?.name ?? cur.sheetName}</Title>
        <Body muted>
          {doseLabel(cur) || cur.doseAsWritten}
          {s.sets > 1 ? ` · set ${phase.set} of ${s.sets}` : ''}
          {sides > 1 ? ` · ${phase.side === 1 ? 'first side' : 'other side'}` : ''}
        </Body>
        {!ex ? <Notice title="No demo for this one yet" kind="warn">{`Follow your sheet: ${cur.doseAsWritten}`}</Notice> : null}
        <View style={{ flex: 1 }} />
        {phase.at === 'rest' ? (
          <View style={{ alignItems: 'center', gap: space.sm }}>
            <Heading>Rest</Heading>
            <Text style={[styles.big, { color: c.accent }]}>{left}</Text>
            <Body muted>{sides > 1 && phase.side === 1 ? 'Then switch sides.' : 'Then the next set.'}</Body>
            <Button title="Skip rest" kind="secondary" onPress={nextSet} style={{ alignSelf: 'stretch' }} />
          </View>
        ) : (
          <View style={{ alignItems: 'center', gap: space.sm }}>
            {!s.duration ? (
              <Text style={[styles.big, { color: c.text }]}>
                {phase.rep}
                <Text style={{ fontSize: 28, color: c.text2 }}> / {target}</Text>
              </Text>
            ) : null}
            {holdFor && timing ? <Heading>{s.duration ? 'Keep going' : 'Hold'} · {left}s</Heading> : null}
            <Button
              title={holdFor ? (timing ? 'Timing…' : s.duration ? `Start ${Math.round(holdFor / 60) || holdFor} ${holdFor >= 60 ? 'min' : 's'} timer` : `Start ${holdFor}s hold`) : 'Rep done'}
              disabled={timing}
              onPress={() => (holdFor ? timer.start(holdFor, 'hold') : repDone())}
              style={{ alignSelf: 'stretch' }}
            />
          </View>
        )}
        <Button title="Skip this exercise" kind="plain" onPress={() => nextExercise(phase.i, false)} />
      </>
    );
  } else if (phase.at === 'painAfter') {
    body = (
      <>
        <Title>How’s your pain now?</Title>
        <PainScale value={painAfter} onPick={setPainAfter} />
        {painAfter != null && painAfter >= PAIN_STOP ? (
          <Notice title="Let your PT know" kind="bad">
            Pain at {painAfter} out of 10 after exercising is more than expected. Rest, and tell your physical therapist
            before your next session.
          </Notice>
        ) : null}
        <View style={{ flex: 1 }} />
        <Button title="Finish" disabled={painAfter == null} onPress={finish} />
      </>
    );
  } else {
    body = (
      <>
        <Title>Session done</Title>
        <Body>
          {done} of {list.length} exercises done{skipped ? `, ${skipped} skipped` : ''}.
        </Body>
        <View style={{ flex: 1 }} />
        <Button title="Back to today" onPress={() => router.back()} />
      </>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: c.canvas, paddingTop: insets.top + space.sm, paddingBottom: insets.bottom + space.sm }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close session" onPress={close} style={styles.close} hitSlop={12}>
        <Text style={{ color: c.accent, fontSize: 17, fontWeight: '600' }}>{phase.at === 'done' ? 'Done' : 'Close'}</Text>
      </Pressable>
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: space.md, gap: space.md },
  close: { alignSelf: 'flex-end', paddingVertical: space.xs },
  scale: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  dot: { width: 52, height: 52, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  big: { fontSize: 72, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
