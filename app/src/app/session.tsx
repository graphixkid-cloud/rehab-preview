// The session, as in the test build: before you begin (with a pain check), then each exercise with its demo and
// instructions read aloud, then a timeline that counts reps and holds aloud by itself, then a pain check and a celebration.
// Pain rule for the test build (not yet signed off by a PT): 7 or more out of 10 means rest and tell your PT.
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { AccessibilityInfo, Alert, Pressable, StyleSheet, useWindowDimensions, View, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';

import { Demo, type Cue } from '@/components/demo';
import { SymbolView, type SFSymbol } from '@/components/symbol';
import { Body, Bullet, Button, Card, Notice, Title, Text, useAnnounce } from '@/components/ui';
import { every, letSleep, stayAwake } from '@/lib/awake';
import { useBack } from '@/lib/back';
import { useLibrary, type LibraryExercise } from '@/lib/library';
import { countsAloud, cueFor, ENCOURAGE, LIFT, segsOf, sessionMinutes, VO, WORDS, type Seg } from '@/lib/pacing';
import { doseLabel, dueOn, plural, sessionExercises, sessionsPerDay, todayKey, type PlanExercise } from '@/lib/plan';
import { doseAloud, forSide, prepLines } from '@/lib/spoken';
import { sessionsToday, hasAccount, useStore } from '@/lib/store';
import { hush, preload, release, say, setVoiceOn, warmUp } from '@/lib/voice';
import { ANDROID, COLUMN, DEVICE, radius, space, useLayout, usePalette } from '@/theme';

const PAIN_STOP = 7;

type Outcome = 'done' | 'started' | 'skipped';
type Phase = 'intro' | 'stop' | 'prep' | 'run' | 'painAfter' | 'done';

function PainScale({ value, onPick }: { value: number | null; onPick(n: number): void }) {
  const c = usePalette();
  const { tablet } = useLayout();
  return (
    <View accessibilityRole="radiogroup" style={[styles.scale, tablet && { maxWidth: 11 * 44 + 10 * 6 }]}>
      {Array.from({ length: 11 }, (_, n) => (
        <Pressable
          key={n}
          accessibilityRole="radio"
          accessibilityLabel={`Pain ${n} out of 10`}
          accessibilityState={{ checked: value === n }}
          onPress={() => onPick(n)}
          style={[
            styles.dot,
            {
              backgroundColor: value === n ? (n >= PAIN_STOP ? c.bad : c.accent) : c.surfaceAlt,
              borderWidth: value === n ? 3 : 1,
              borderColor: value === n ? c.text : c.border,
            },
          ]}>
          <Text
            maxFontSizeMultiplier={1.2}
            style={{
              color: value === n ? c.onAccent : c.text,
              fontWeight: '600',
              fontSize: 17,
            }}>
            {n}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const nameOf = (e: PlanExercise, ex?: LibraryExercise) => ex?.name ?? e.sheetName;

export default function SessionPlayer() {
  useKeepAwake();
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { width, height, fontScale, tablet, wide, windowed, split } = useLayout();
  const big = fontScale > 1.3;
  // Bigger demo and timer on iPad; iPad landscape puts the demo beside the instructions or the timer.
  const demoH = tablet ? Math.min(510, height * (split ? 0.54 : 0.46)) : big ? 190 : wide ? height * 0.36 : Math.min(278, height * 0.3);
  // Slightly larger text on a phone: a little less demo and ring, so the rep count stays above the buttons.
  const snug = !tablet && fontScale > 1.1;
  // During the exercise a name that needs two lines takes its second line from the demo, not from the rep count.
  // Android phones are often shorter than an iPhone: the demo gives way there too. 530 is everything else on the screen.
  const room = height - insets.top - insets.bottom - 530 - 150 * (fontScale - 1);
  // Large text on a short Android window: a small demo, so the countdown shows without scrolling.
  const runH = !ANDROID || tablet || wide ? demoH : big ? (height < 720 ? 110 : demoH) : Math.max(140, Math.min(demoH, room));
  const runDemoH = (name: string) => (tablet || wide || big || name.length <= 22 ? runH : runH - 34 * fontScale);
  const ringSize = tablet ? 220 : big ? 120 : snug ? 130 : 150;
  // Large text on a narrow Android phone: the two main buttons go one above the other, or their words break in the middle.
  const stacked = ANDROID && width < 315 * Math.min(fontScale, 1.3);
  const pair = stacked ? { gap: space.xs } : styles.row;
  const grow = stacked ? undefined : { flex: 1 };
  const lib = useLibrary();
  const store = useStore();
  const { plan, prefs, logSession, logs, setPrefs } = store;

  const all = useMemo(() => (plan ? dueOn(plan) : []), [plan]);
  const total = sessionsPerDay(all);
  // Fixed when the session opens: logging the session moves sessionsToday on, which must not change this screen.
  const [slot] = useState(() => Math.min(sessionsToday(logs), Math.max(0, total - 1)));
  const [extra] = useState(() => total > 0 && sessionsToday(logs) >= total);
  const list = useMemo(() => sessionExercises(all, slot, total), [all, slot, total]);
  const timelines = useMemo(() => list.map((e) => segsOf(e, prefs.pace)), [list, prefs.pace]);

  const [phase, setPhase] = useState<Phase>('intro');
  const [painBefore, setPainBefore] = useState<number | null>(null);
  const [painAfter, setPainAfter] = useState<number | null>(null);
  const [i, setI] = useState(0); // exercise
  const [k, setK] = useState(0); // segment
  const [left, setLeft] = useState(0);
  const [paused, setPaused] = useState(false);
  // One outcome per exercise, so Back or Repeat last never counts an exercise twice.
  const [outcome, setOutcome] = useState<Record<string, Outcome>>({});
  const withOutcome = (o: Outcome) => Object.keys(outcome).filter((key) => outcome[key] === o);
  const done = withOutcome('done');
  const started = withOutcome('started');
  const skipped = withOutcome('skipped');
  // Every exercise skipped: not a session, so it stays on today's list and the free one isn't used up.
  const counts = done.length + started.length > 0;
  // Where Skip was tapped, so one tap goes back. Offered for a few seconds.
  const [undo, setUndo] = useState<{ i: number; k: number; left: number; phase: Phase; outcome: Record<string, Outcome> } | null>(null);

  useEffect(() => {
    setVoiceOn(prefs.voice);
    warmUp();
    return () => hush();
  }, [prefs.voice]);
  useEffect(() => release, []);

  // Android: the count goes on with the phone locked. Asked for again at each exercise, see lib/awake.ts.
  const exercising = phase === 'prep' || phase === 'run';
  useEffect(() => {
    if (exercising) stayAwake();
    else letSleep();
  }, [exercising, i]);
  useEffect(() => letSleep, []);

  useEffect(() => {
    if (!undo) return;
    let id: ReturnType<typeof setTimeout> | undefined;
    let gone = false;
    // Longer with VoiceOver: finding the button takes a few swipes.
    AccessibilityInfo.isScreenReaderEnabled().then((on) => {
      if (!gone) id = setTimeout(() => setUndo(null), on ? 20000 : 5000);
    });
    return () => {
      gone = true;
      clearTimeout(id);
    };
  }, [undo]);
  const skippedOne = undo ? list[undo.i] : undefined;
  useAnnounce(skippedOne ? `${nameOf(skippedOne, lib?.[skippedOne.libraryId ?? ''])} skipped. The Undo button is above the main buttons.` : null);

  const cur = list[i];
  const ex = cur ? forSide(lib?.[cur.libraryId ?? ''], cur.side) : undefined;
  const segs = timelines[i] ?? [];
  const seg: Seg | undefined = segs[k];
  const lift = !!seg && segs.some((s) => s.kind === 'hold');
  const hasHold = !!cur?.holdSeconds;

  function enterSeg(n: number) {
    const s = segs[n];
    setK(n);
    setLeft(s.dur);
    const cue = cueFor(s, cur.libraryId, hasHold);
    // A word of encouragement between sets.
    if (s.kind === 'rest') cue.unshift(ENCOURAGE[(i + s.set) % ENCOURAGE.length]);
    if (cue.length) say(cue);
  }

  const prepOf = (n: number, prevName: string | null) => {
    const e = list[n];
    return e ? prepLines(e, forSide(lib?.[e.libraryId ?? ''], e.side), prevName) : [];
  };

  // The first exercise's lines load while the pain question is on screen.
  const loadFirst = useEffectEvent(() => preload(prepOf(0, null)));
  useEffect(() => {
    if (lib) loadFirst();
  }, [lib, prefs.voice]);

  function prep(n: number, prevName: string | null) {
    setI(n);
    setK(0);
    setPaused(false);
    setPhase('prep');
    say(prepOf(n, prevName));
  }

  function finishExercise(wasDone: boolean) {
    // Any rep or second counts as started. A better result from an earlier go is kept.
    const begun = phase === 'run' && !!seg && seg.kind !== 'ready' && (k > 1 || left < seg.dur);
    const now: Outcome = wasDone ? 'done' : begun ? 'started' : 'skipped';
    const rank = { skipped: 0, started: 1, done: 2 };
    setOutcome((o) => ({ ...o, [cur.key]: o[cur.key] && rank[o[cur.key]] > rank[now] ? o[cur.key] : now }));
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (i + 1 < list.length) prep(i + 1, wasDone ? (ex?.name ?? '') : null);
    else {
      setPhase('painAfter');
      say(wasDone ? ['That was the last one. Well done.'] : ["That's the end of the session."]);
    }
  }

  function skip() {
    setUndo({ i, k, left, phase, outcome });
    finishExercise(false);
  }

  function undoSkip() {
    if (!undo) return;
    hush();
    setOutcome(undo.outcome);
    setI(undo.i);
    setK(undo.k);
    setLeft(undo.left);
    setPhase(undo.phase);
    // Mid-exercise it comes back paused, so the count doesn't run on before they're in position.
    setPaused(undo.phase === 'run');
    setUndo(null);
  }

  // One tick a second while a segment is playing.
  const tick = useEffectEvent(() => {
    if (!seg) return;
    const next = left - 1;
    if (next > 0) {
      setLeft(next);
      if (countsAloud(seg, hasHold, lift, next)) say(String(next));
      return;
    }
    if (k + 1 < segs.length) enterSeg(k + 1);
    else finishExercise(true);
  });

  const running = phase === 'run' && !paused && !!seg && seg.kind !== 'free';
  useEffect(() => {
    if (!running) return;
    return every(1000, () => tick());
  }, [running]);

  function start() {
    if (painBefore != null && painBefore >= PAIN_STOP) return setPhase('stop');
    prep(0, null);
  }

  function ready() {
    setUndo(null);
    setPhase('run');
    enterSeg(0);
  }

  // After the first session that counted comes setup: account, reminders, sharing. The account is asked about once more after session 3.
  const askAgain = prefs.accountAsked && !prefs.accountAskedAgain && logs.length >= 3 && !hasAccount(store.session) && store.session?.kind !== 'dev';
  const askNext = counts && (!prefs.accountAsked || askAgain);
  function leaveSummary() {
    hush();
    if (askNext) router.replace({ pathname: '/save-plan', params: askAgain ? { again: '1' } : {} });
    else router.dismissTo('/');
  }

  function close() {
    // Close and Android's back go where the button goes, so setup isn't missed.
    if (phase === 'done') return leaveSummary();
    if (phase === 'stop' || phase === 'intro') {
      hush();
      return router.dismissTo('/');
    }
    // Already paused when they tapped close: Keep going leaves it paused.
    const was = paused;
    setPaused(true);
    hush();
    Alert.alert('End this session?', "What you've done so far won't be saved.", [
      {
        text: 'Keep going',
        style: 'cancel',
        onPress: () => setPaused(was),
      },
      {
        text: 'End session',
        style: 'destructive',
        onPress: () => {
          hush();
          router.dismissTo('/');
        },
      },
    ]);
  }

  // Android's back button does the same as the X: it asks first when there is something to lose.
  useBack(() => {
    close();
    return true;
  });

  async function finish() {
    setUndo(null);
    if (counts) {
      await logSession({
        date: todayKey(),
        at: new Date().toISOString(),
        done: done.length,
        started: started.length,
        skipped: skipped.length,
        painBefore,
        painAfter,
      });
    }
    setPhase('done');
    if (done.length === list.length) say(['Every exercise done. Well done.']);
    else if (done.length || started.length) say(['Well done for what you did today.']);
  }

  let body: React.ReactNode;
  let footer: React.ReactNode = null;
  const scroll = (children: React.ReactNode) => (
    <ScrollView
      key={`${phase}-${i}`}
      style={{ flex: 1 }}
      contentContainerStyle={{ gap: space.md, paddingBottom: space.md }}
      showsVerticalScrollIndicator={false}>
      {children}
    </ScrollView>
  );

  if (phase === 'intro') {
    const positions: string[] = [];
    for (const e of list) {
      const p = lib?.[e.libraryId ?? '']?.position;
      if (p && positions.at(-1) !== p) positions.push(p);
    }
    body = scroll(
      <>
        <View>
          <Body muted style={{ fontWeight: '600' }}>
            {extra ? 'Extra session' : `Session ${slot + 1} of ${total}${prefs.times[slot] ? ` · ${prefs.times[slot]}` : ''}`}
          </Body>
          <Title>Before you begin</Title>
        </View>
        <Card>
          <Body style={{ fontWeight: '600' }}>First, how’s the pain right now?</Body>
          <Body muted style={{ fontSize: 15 }}>
            0 is no pain, 10 is the worst you can imagine. It shows whether your pain eases over the weeks.
          </Body>
          <PainScale value={painBefore} onPick={setPainBefore} />
        </Card>
        <Row icon="timer" title={`${plural(list.length, 'exercise')}, about ${plural(sessionMinutes(timelines), 'minute')}`}>
          {list.map((e) => nameOf(e, lib?.[e.libraryId ?? ''])).join(', ')}.
        </Row>
        {positions.length ? (
          <Row icon="sofa" title="Where you’ll be">
            {positions.map((p, n) => (n ? p.toLowerCase() : p)).join(', then ')}.
            {positions.every((p) => /lying/i.test(p)) ? ' A bed or a firm sofa is fine.' : ''}
          </Row>
        ) : null}
        <Row icon={prefs.voice ? 'speaker.wave.2' : 'eye'} title="How it works">
          Each exercise starts with a demo and its instructions. Then{' '}
          {prefs.voice ? 'a voice counts each rep, so you can put the ' + DEVICE + ' down' : 'the app counts and times each rep on screen'}. Pause any time.
        </Row>
      </>,
    );
    footer = (
      <>
        <Body muted style={{ fontSize: 15, textAlign: 'center' }}>
          If an exercise hurts, pause or skip it.
        </Body>
        <Button title="Start" icon="play.fill" disabled={painBefore == null} onPress={start} />
        <Fade shown={painBefore == null}>
          <Button title="Skip rating and start" kind="plain" onPress={start} />
        </Fade>
      </>
    );
  } else if (phase === 'stop') {
    body = scroll(
      <>
        <Title>Rest today</Title>
        <Notice title="Your pain is high" kind="bad">
          {`With pain at ${painBefore} out of 10, skip this session and let your physical therapist know. If the pain is sudden or severe, call your doctor.`}
        </Notice>
      </>,
    );
    footer = <Button title="Close" onPress={() => router.dismissTo('/')} />;
  } else if (phase === 'prep' && cur) {
    const prev = i > 0 ? list[i - 1] : null;
    const prevDone = prev ? done.includes(prev.key) : false;
    // In iPad landscape this sits above the instructions, so it doesn't push the demo off the screen.
    const cheer =
      prev && prevDone ? (
        <View style={[styles.banner, { backgroundColor: c.okBg }]} accessibilityLiveRegion="polite">
          <SymbolView name="checkmark.circle.fill" size={30} tintColor={c.ok} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 19, fontWeight: '700', color: c.ok }}>{nameOf(prev, lib?.[prev.libraryId ?? ''])} done. Well done!</Text>
            <Text style={{ fontSize: 15, color: c.ok }}>
              {done.length} of {list.length} finished. Rest as long as you need.
            </Text>
          </View>
        </View>
      ) : null;
    const heading = (
      <View>
        <Body muted style={{ fontWeight: '600' }}>
          {i === 0 ? 'First exercise' : 'Next exercise'}
        </Body>
        <Title style={{ fontSize: 28 }}>{nameOf(cur, ex)}</Title>
        <Body aloud={doseAloud(doseLabel(cur) || cur.doseAsWritten)} style={{ fontWeight: '600', color: c.accent }}>
          {doseLabel(cur) || cur.doseAsWritten}
        </Body>
        {cur.reps == null && cur.doseAsWritten && doseLabel(cur) ? <Body muted>On your sheet: “{cur.doseAsWritten}”</Body> : null}
      </View>
    );
    const how = (
      <>
        {ex ? (
          <Section label="GET IN POSITION">
            <Body>
              <Body style={{ fontWeight: '700' }}>{ex.position}.</Body> {ex.setup}
            </Body>
          </Section>
        ) : null}
        {ex ? (
          <Section label="HOW">
            {ex.steps.map((s, n) => (
              <Bullet key={s} marker={`${n + 1}.`}>
                {s}
              </Bullet>
            ))}
          </Section>
        ) : cur.notes ? null : (
          <Notice title="Not described on your sheet">
            Your sheet names this exercise but doesn’t describe it. Do it the way your PT showed you. Not sure? Skip it and ask at your next visit.
          </Notice>
        )}
        {cur.notes ? (
          <Section label="FROM YOUR SHEET">
            <Body>{cur.notes}</Body>
          </Section>
        ) : null}
        <Body muted style={{ fontSize: 15 }}>
          Hurts or not possible today? Skip it. Your summary will show it as skipped.
        </Body>
      </>
    );
    body = scroll(
      <>
        {split ? null : cheer}
        {split ? (
          <View style={{ flexDirection: 'row', gap: space.xl }}>
            <View style={{ width: '55%', gap: space.md }}>
              {heading}
              <Demo exercise={ex} side={cur.side} height={demoH} holds={hasHold} />
            </View>
            <View style={{ flex: 1, gap: space.md }}>
              {cheer}
              {how}
            </View>
          </View>
        ) : (
          <>
            {heading}
            <Demo exercise={ex} side={cur.side} height={demoH} holds={hasHold} />
            {how}
          </>
        )}
      </>,
    );
    footer = (
      <>
        <View style={pair}>
          <Button title="I’m ready" icon="play.fill" style={grow} onPress={ready} />
          <Button title="Skip exercise" kind="secondary" style={{ paddingHorizontal: 20 }} onPress={skip} />
        </View>
        <View style={styles.row}>
          {/* Side by side the long names don't fit on a small Android phone, and Android can't shrink them neatly. */}
          <Button title={ANDROID && i > 0 ? 'Replay' : 'Replay instructions'} icon={stacked ? undefined : 'speaker.wave.2'} kind="plain" style={{ flex: 1 }} onPress={() => say(prepLines(cur, ex, null))} />
          {i > 0 ? <Button title={ANDROID ? 'Previous' : 'Previous exercise'} icon={stacked ? undefined : 'arrow.counterclockwise'} kind="plain" style={{ flex: 1 }} onPress={() => prep(i - 1, null)} /> : null}
        </View>
      </>
    );
  } else if (phase === 'run' && cur && seg) {
    const vo = cur.libraryId ? (VO[cur.libraryId] ?? (hasHold ? undefined : WORDS[cur.libraryId])) : undefined;
    // The demo does what the count says: moves on a move, stays still through a hold.
    const cue: Cue = {
      key: `${i}-${k}`,
      kind:
        seg.kind === 'act'
          ? hasHold && !lift
            ? 'squeeze'
            : 'move'
          : seg.kind === 'ret'
            ? 'back'
            : seg.kind === 'hold'
              ? 'hold'
              : seg.kind === 'timed' || seg.kind === 'free'
                ? 'loop'
                : 'still',
      seconds: seg.dur,
      elapsed: Math.max(0, seg.dur - left),
      paused,
      rep: seg.rep,
      side: seg.side,
    };
    const word =
      seg.kind === 'ready'
        ? 'Get ready'
        : seg.kind === 'rest'
          ? 'Rest'
          : seg.kind === 'switch'
            ? 'Switch sides'
            : seg.kind === 'timed'
              ? 'Keep going'
              : seg.kind === 'free'
                ? 'Your sheet says'
                : seg.kind === 'hold' || (seg.kind === 'act' && hasHold && !(cur.libraryId && LIFT.has(cur.libraryId)))
                  ? 'Hold'
                  : seg.kind === 'act'
                    ? (vo?.[0] ?? 'Go')
                    : (vo?.[1] ?? (hasHold ? 'Relax' : 'Back'));
    // Before the first rep and between sets, say what's next rather than "Rep 0".
    const between = seg.kind === 'ready' || seg.kind === 'rest' || seg.kind === 'switch';
    const sub = [
      between && seg.kind === 'rest' && seg.set > 1 ? `Set ${seg.set - 1} done. Next: set ${seg.set} of ${seg.sets}` : null,
      between && seg.kind === 'ready' && seg.reps ? `${seg.reps} ${seg.reps === 1 ? 'rep' : 'reps'}, starting soon` : null,
      !between && seg.reps ? `Rep ${seg.rep} of ${seg.reps}` : null,
      !between && seg.sets > 1 ? `Set ${seg.set} of ${seg.sets}` : null,
      seg.side
        ? cur.side === 'each' || cur.side === 'both'
          ? seg.side === 1
            ? 'First side'
            : 'Second side'
          : seg.side === 1
            ? 'Operated side'
            : 'Other side'
        : null,
    ]
      .filter(Boolean)
      .join(' · ');
    const timeLeft = seg.kind === 'timed' ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : String(left);
    // With no demo to follow, the sheet's own words stay on screen during the exercise.
    const fromSheet = !ex && cur.notes ? <Body>{cur.notes}</Body> : null;
    // One thing for VoiceOver to read, instead of a number, a word and a line.
    const secs = (n: number) => `${n} ${n === 1 ? 'second' : 'seconds'}`;
    const mins = Math.floor(left / 60);
    const timeAloud = mins ? `${mins} ${mins === 1 ? 'minute' : 'minutes'}${left % 60 ? ` ${secs(left % 60)}` : ''}` : secs(left);
    const countAloud =
      seg.kind === 'free'
        ? `${word}: ${doseAloud(cur.doseAsWritten)}`
        : [paused ? 'Paused' : word, sub.replaceAll(' · ', ', '), `${timeAloud} left`].filter(Boolean).join('. ');
    const frac = seg.dur ? 1 - left / seg.dur : 0;
    const calm = seg.kind === 'rest' || seg.kind === 'ready' || seg.kind === 'switch';
    body = (
      // Scrolls only when large text makes it taller than the screen, so nothing hides behind the buttons.
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          flexGrow: 1,
          gap: split ? space.xl : space.md,
          flexDirection: split ? 'row' : 'column',
          alignItems: split ? 'center' : 'stretch',
        }}
        showsVerticalScrollIndicator={false}>
        {split ? (
          <View style={{ width: '55%', gap: space.md }}>
            <Title style={{ fontSize: snug ? 25 : 28 }}>{nameOf(cur, ex)}</Title>
            <Demo exercise={ex} side={cur.side} height={runDemoH(nameOf(cur, ex))} cue={cue} />
            {fromSheet}
          </View>
        ) : (
          <>
            <Demo exercise={ex} side={cur.side} height={runDemoH(nameOf(cur, ex))} cue={cue} />
            <Title style={{ fontSize: snug ? 25 : 28 }}>{nameOf(cur, ex)}</Title>
            {fromSheet}
          </>
        )}
        <View
          accessible
          accessibilityLabel={countAloud}
          accessibilityLiveRegion="polite"
          style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
          {seg.kind === 'free' ? null : (
            <Ring frac={frac} size={ringSize} color={calm ? c.accent : c.text} track={c.surfaceAlt}>
              <Text
                maxFontSizeMultiplier={1}
                style={[
                  styles.big,
                  { color: calm ? c.accent : c.text },
                  { fontSize: Math.min(64, ringSize * (seg.kind === 'timed' ? 0.27 : big || snug ? 0.36 : 1)) },
                ]}>
                {timeLeft}
              </Text>
              {seg.kind === 'timed' ? null : (
                <Text maxFontSizeMultiplier={1.2} style={{ fontSize: 13, color: c.text2 }}>
                  {left === 1 ? 'second' : 'seconds'}
                </Text>
              )}
            </Ring>
          )}
          <Text style={{ fontSize: 28, fontWeight: '700', color: c.text, textAlign: 'center' }}>{paused && seg.kind !== 'free' ? 'Paused' : word}</Text>
          <Body muted style={{ textAlign: 'center' }}>
            {seg.kind === 'free'
              ? cur.doseAsWritten
              : paused
                ? `${timeLeft}${seg.kind === 'timed' ? '' : left === 1 ? ' second' : ' seconds'} left`
                : sub || ' '}
          </Body>
        </View>
      </ScrollView>
    );
    footer =
      seg.kind === 'free' ? (
        <View style={pair}>
          <Button title="Done" icon="checkmark" style={grow} onPress={() => finishExercise(true)} />
          <Button title="Skip exercise" kind="secondary" style={{ paddingHorizontal: 20 }} onPress={skip} />
        </View>
      ) : (
        <>
          <View style={pair}>
            <Button
              title={paused ? 'Resume' : 'Pause'}
              icon={paused ? 'play.fill' : 'pause.fill'}
              style={grow}
              onPress={() => {
                if (!paused) hush();
                setPaused((p) => !p);
              }}
            />
            <Button title="Skip exercise" kind="secondary" style={{ paddingHorizontal: 20 }} onPress={skip} />
          </View>
          <View style={[styles.row, { opacity: calm ? 1 : 0 }]} pointerEvents={calm ? 'auto' : 'none'} accessibilityElementsHidden={!calm}>
            <Button title="Start now" kind="plain" style={{ flex: 1 }} onPress={() => enterSeg(k + 1)} />
            <Button title="More time" kind="plain" style={{ flex: 1 }} onPress={() => setLeft((l) => l + 15)} />
          </View>
        </>
      );
  } else if (phase === 'painAfter') {
    body = scroll(
      <>
        <Title>How’s your pain now?</Title>
        <Body muted>Same scale as before: 0 is no pain, 10 is the worst you can imagine.</Body>
        <PainScale value={painAfter} onPick={setPainAfter} />
        {painAfter != null && painAfter >= PAIN_STOP ? (
          <Notice announce title="Let your PT know" kind="bad">
            {`Pain at ${painAfter} out of 10 after exercising is more than expected. Rest, and tell your physical therapist before your next session.`}
          </Notice>
        ) : null}
      </>,
    );
    footer = (
      <>
        <Button title="Finish" disabled={painAfter == null} onPress={finish} />
        <Fade shown={painAfter == null}>
          <Button title="Skip rating and finish" kind="plain" onPress={finish} />
        </Fade>
      </>
    );
  } else {
    const streakDays = new Set([...logs.map((l) => l.date), todayKey()]).size;
    body = scroll(
      <View style={{ alignItems: 'center', gap: space.md, marginTop: space.xl }}>
        <SymbolView
          name={!done.length ? 'pause.circle' : done.length < list.length ? 'checkmark.circle' : 'checkmark.seal.fill'}
          size={84}
          tintColor={done.length ? c.ok : c.text2}
        />
        <Title style={{ textAlign: 'center' }}>
          {done.length < list.length ? 'Session ended' : logs.length <= 1 ? 'First session done' : extra ? 'Extra session done' : `Session ${slot + 1} done`}
        </Title>
        <Body style={{ textAlign: 'center' }}>
          {done.length} of {plural(list.length, 'exercise')} done
          {started.length ? `, ${started.length} started` : ''}
          {skipped.length ? `, ${skipped.length} skipped` : ''}.
        </Body>
        <Body muted style={{ textAlign: 'center' }}>
          {painBefore == null && painAfter == null ? 'Pain not rated.' : `Pain ${painBefore ?? 'not rated'} before, ${painAfter ?? 'not rated'} after.`}
        </Body>
        <Body muted style={{ textAlign: 'center' }}>
          {!done.length
            ? started.length
              ? 'What you did still counts.'
              : `You skipped every exercise, so this one isn’t counted.${extra ? '' : ' It’s still on your list for today.'}`
            : streakDays > 1
              ? `You’ve exercised on ${streakDays} days.`
              : logs.length <= 1
                ? 'Your first session in MendPace.'
                : `${sessionsToday(logs)} ${sessionsToday(logs) === 1 ? 'session' : 'sessions'} today.`}
        </Body>
        {plan?.aftercareNotes?.length ? (
          <View style={{ width: '100%' }}>
            <Notice title="After each session">{plan.aftercareNotes.join('\n')}</Notice>
          </View>
        ) : null}
      </View>,
    );
    footer = <Button title={askNext ? 'Continue' : 'Back to today'} onPress={leaveSummary} />;
  }

  const inPlayer = phase === 'prep' || phase === 'run';
  return (
    <View style={{ flex: 1, backgroundColor: c.canvas }}>
      <View
        style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom + (ANDROID ? space.md : space.sm), maxWidth: split && inPlayer ? 1100 : COLUMN + 2 * space.md }]}>
        <View style={styles.top}>
          {/* On iPad this is as wide as the two buttons on the right, so the count sits in the centre. In a window the arrow moves clear of the window buttons. */}
          <View style={windowed ? { width: 96, alignItems: 'flex-end' } : { width: wide ? 88 : 44 }}>
            {inPlayer && i > 0 ? <IconButton icon="chevron.left" label="Back to the previous exercise" onPress={() => prep(i - 1, null)} /> : null}
          </View>
          <Body muted aloud={inPlayer ? `Exercise ${i + 1} of ${list.length}` : undefined} style={{ fontWeight: '600' }}>
            {inPlayer ? `${i + 1} of ${list.length}` : ''}
          </Body>
          <View style={{ flexDirection: 'row' }}>
            <IconButton
              icon={prefs.voice ? 'speaker.wave.2.fill' : 'speaker.slash.fill'}
              label={prefs.voice ? 'Mute the voice' : 'Turn the voice on'}
              onPress={() => {
                hush();
                setPrefs({ voice: !prefs.voice });
              }}
            />
            <IconButton icon="xmark" label={phase === 'done' ? 'Close' : 'End session'} onPress={close} />
          </View>
        </View>
        {body}
        {footer ? (
          <View style={{ paddingTop: phase === 'run' ? 0 : space.sm }}>
            {/* Text that scrolls under the buttons fades out here instead of being cut off at the button's edge. */}
            {phase === 'run' ? null : (
              <View
                pointerEvents="none"
                style={[styles.fade, { experimental_backgroundImage: `linear-gradient(180deg, ${c.canvas}00 0%, ${c.canvas} 100%)` }]}
              />
            )}
            <View style={{ gap: space.xs, width: '100%', maxWidth: COLUMN, alignSelf: 'center' }}>
              {undo && (phase === 'prep' || phase === 'painAfter') ? (
                <View style={[styles.undo, { backgroundColor: c.text }]} accessibilityLiveRegion="polite">
                  <Text style={{ flex: 1, fontSize: 17, color: c.canvas }}>{nameOf(list[undo.i], lib?.[list[undo.i].libraryId ?? ''])} skipped</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel="Undo skip" onPress={undoSkip} hitSlop={8} style={styles.undoBtn}>
                    <Text style={{ fontSize: 17, fontWeight: '700', color: c.canvas, textDecorationLine: 'underline' }}>Undo</Text>
                  </Pressable>
                </View>
              ) : null}
              {footer}
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** Hides something but keeps its place, so the buttons around it don't move. */
function Fade({ shown, children }: { shown: boolean; children: React.ReactNode }) {
  return (
    <View
      style={{ opacity: shown ? 1 : 0 }}
      pointerEvents={shown ? 'auto' : 'none'}
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}>
      {children}
    </View>
  );
}

function IconButton({ icon, label, onPress }: { icon: SFSymbol; label: string; onPress(): void }) {
  const c = usePalette();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6} style={styles.iconBtn}>
      <SymbolView name={icon} size={22} tintColor={c.accent} />
    </Pressable>
  );
}

function Row({ icon, title, children }: { icon: SFSymbol; title: string; children: React.ReactNode }) {
  const c = usePalette();
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <SymbolView name={icon} size={24} tintColor={c.accent} style={{ marginTop: 2 }} />
      <View style={{ flex: 1, gap: 2 }}>
        <Body style={{ fontWeight: '600' }}>{title}</Body>
        <Body muted>{children}</Body>
      </View>
    </View>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  const c = usePalette();
  return (
    <View style={{ gap: 4 }}>
      <Text accessibilityRole="header" accessibilityLabel={label.toLowerCase()} style={{ fontSize: 13, fontWeight: '600', letterSpacing: 0.8, color: c.text2 }}>
        {label}
      </Text>
      {children}
    </View>
  );
}

function Ring({ frac, size, color, track, children }: { frac: number; size: number; color: string; track: string; children: React.ReactNode }) {
  const { scale } = useWindowDimensions();
  const stroke = 12;
  const r = (size - stroke) / 2 - 0.5; // half a point spare, or Android shaves the edge flat
  const len = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {/* Android: the ring keeps the display size it was first drawn at, so a new display size draws a new one. */}
      <Svg key={scale} width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${len} ${len}`}
          strokeDashoffset={len * (1 - Math.max(0, Math.min(1, frac)))}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: space.md, gap: space.sm, width: '100%', alignSelf: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  banner: { flexDirection: 'row', gap: 12, alignItems: 'center', padding: 12, borderRadius: radius.md, borderCurve: 'continuous' },
  // Floats over the bottom of the page, so nothing moves when it comes and goes.
  undo: {
    position: 'absolute',
    bottom: '100%',
    left: 0,
    right: 0,
    marginBottom: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: space.md,
    paddingVertical: 4,
    borderRadius: radius.md,
    borderCurve: 'continuous',
  },
  // Reaches over the gap between the page and the buttons.
  fade: { position: 'absolute', left: 0, right: 0, top: -space.sm - space.lg, height: space.lg + space.sm },
  undoBtn: { minHeight: 48, paddingHorizontal: space.md, justifyContent: 'center' },
  scale: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, maxWidth: 6 * 44 + 5 * 6 },
  dot: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  big: { fontSize: 64, fontWeight: '700', fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', gap: space.sm },
});
