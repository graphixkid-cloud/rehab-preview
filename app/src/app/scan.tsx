// P05 Scan → P06 Check the numbers (one question at a time) → P07 Check your plan → save.
// Edge cases from the Figma flow: E01 camera off (photos instead), E02 page not readable, E03 exercise not known, E04 offline.
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Thumb } from '@/components/demo';
import { Reading } from '@/components/reading';
import { Badge, Body, Bullet, Button, Card, Heading, Notice, Screen, Title } from '@/components/ui';
import { readSheet, type ApiError } from '@/lib/api';
import { useBack } from '@/lib/back';
import { useLibrary } from '@/lib/library';
import { buildPlan, diffPlans, doseLabel, type Change, type SheetResult, type Side, isUnsure, isTwoSided, NOT_SURE } from '@/lib/plan';
import { canScan, pickPhotos, scanPages, type Page } from '@/lib/scan';
import { doseAloud } from '@/lib/spoken';
import { useStore } from '@/lib/store';
import { ANDROID, DEVICE, radius, space, usePalette } from '@/theme';

const MAX_PAGES = 4;
type Phase = 'start' | 'reading' | 'unreadable' | 'notplan' | 'question' | 'check' | 'held';

// Only when every exercise that names a side names the same one; mixed sheets must ask.
function usualSide(list: { side: Side | null; libraryId: string | null }[]): Side | null {
  const sides = new Set(
    list
      .filter((e) => !isTwoSided(e))
      .map((e) => e.side)
      .filter((x): x is Side => x != null),
  );
  return sides.size === 1 ? [...sides][0] : null;
}

// "I'm not sure. Ask my PT": never fill in a side for that exercise.
const unsure = (e: { notes?: string | null }) =>
  !!e.notes?.split(' · ').some((n) => n.startsWith(`${NOT_SURE}:`) && /\b(side|leg|legs|arm|arms|which)\b/i.test(n));

const CHANGE: Record<Change, { label: string; kind: 'ok' | 'warn' | 'bad' | 'info' }> = {
  new: { label: 'New', kind: 'ok' },
  changed: { label: 'Changed', kind: 'warn' },
  same: { label: 'Same as before', kind: 'info' },
  removed: { label: 'Removed', kind: 'bad' },
};

export default function Scan() {
  const { go } = useLocalSearchParams<{ go?: 'scan' | 'photos' }>();
  const c = usePalette();
  const lib = useLibrary();
  const { plan, savePlan, ensureSession, signOut } = useStore();
  const [phase, setPhase] = useState<Phase>('start');
  const [pages, setPages] = useState<Page[]>([]);
  const [result, setResult] = useState<SheetResult | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [q, setQ] = useState(0);
  const [side, setSide] = useState<Side | null>(null);
  const [tries, setTries] = useState(0);
  // Photos that couldn't be read because of the connection or the server, kept so they don't have to be taken again.
  const [held, setHeld] = useState<{ all: Page[]; keep: Page[]; offline: boolean; message: string } | null>(null);
  const [why, setWhy] = useState<string | null>(null);
  const started = useRef(false);
  const readId = useRef(0);
  const [opening, setOpening] = useState(!!go);

  async function add(source: 'scan' | 'photos', keep = pages) {
    try {
      const room = MAX_PAGES - keep.length;
      const more = source === 'scan' && canScan() ? (await scanPages()).slice(0, room) : await pickPhotos(room);
      setOpening(false);
      if (!more.length) return;
      await readPages([...keep, ...more], keep);
    } catch (e) {
      setOpening(false);
      console.warn(`Couldn't get pages from ${source}:`, e);
      if (source === 'photos' || !canScan()) {
        Alert.alert('We couldn’t open that photo', 'Try again, or choose a different photo.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Choose photos', onPress: () => add('photos', keep) },
        ]);
        return;
      }
      // E01: the camera is off for MendPace. On Android the scanner belongs to Google Play services and needs no camera
      // permission; it fails when it can't be downloaded or the phone has too little memory.
      Alert.alert(
        ANDROID ? 'The scanner didn’t open' : 'The camera is off for MendPace',
        ANDROID
          ? 'No problem. Take a photo of each page with your camera app, then choose the photos here. Or check your connection and try the scanner again.'
          : 'No problem. You can still bring in your plan from photos you already took. To scan instead, turn on the camera in Settings, then MendPace.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Choose photos', onPress: () => add('photos', keep) },
        ],
      );
    }
  }

  /** `keep` is what stays when these pages turn out to be no use. */
  async function readPages(all: Page[], keep: Page[]) {
    setPages(all);
    if (!(await read(all, keep))) setPages(keep);
  }

  function dropHeld() {
    if (!held) return;
    setPages(held.keep);
    setHeld(null);
    setPhase(result ? 'check' : 'start');
  }

  // Android's back button: to the question before, instead of losing the scan.
  useBack(() => {
    if (phase === 'held' && result) {
      dropHeld();
      return true;
    }
    if (phase !== 'question' || q === 0) return false;
    setQ(q - 1);
    return true;
  });

  async function read(all: Page[], keep: Page[]): Promise<boolean> {
    setPhase('reading');
    const id = ++readId.current;
    try {
      const s = await ensureSession();
      const r = await readSheet(
        s.token,
        all.map((p) => p.image),
      );
      if (id !== readId.current) return false; // cancelled
      setWhy(r.reason);
      if (r.kind === 'unreadable') {
        setTries((t) => t + 1);
        setPhase('unreadable');
        return false;
      }
      setResult(r);
      setAnswers({});
      setQ(0);
      setSide(null);
      if (r.kind === 'not_a_plan') setPhase('notplan');
      else setPhase(r.questions.length ? 'question' : 'check');
      return true;
    } catch (e) {
      if (id !== readId.current) return false;
      const err = e as ApiError;
      if (err.code === 'unreadable') {
        setTries((t) => t + 1);
        setPhase('unreadable');
        return false;
      }
      if (err.code === 'signed_out') {
        setPhase(result ? 'check' : 'start');
        Alert.alert('Please start again', err.message, [{ text: 'OK', onPress: signOut }]);
        return false;
      }
      setHeld({ all, keep, offline: err.code === 'offline', message: err.message });
      setPhase('held');
      return true;
    }
  }

  // Comes straight from the camera tips: open the scanner or the photos right away.
  useEffect(() => {
    if (started.current || !go) return;
    started.current = true;
    add(go);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [go]);

  async function save() {
    if (!result) return;
    const first = !plan;
    const next = buildPlan(result, answers);
    const fill = side ?? usualSide(next.exercises);
    if (fill) next.exercises = next.exercises.map((e) => (e.side == null && !unsure(e) ? { ...e, side: fill } : e));
    await savePlan(next);
    if (first) router.replace('/setup');
    else router.dismissTo('/');
  }

  const thumbs = pages.length ? (
    <ScrollView horizontal contentContainerStyle={{ gap: space.sm }} showsHorizontalScrollIndicator={false}>
      {pages.map((p, i) => (
        <Image key={p.uri} source={p.uri} style={[styles.thumb, { borderColor: c.border }]} contentFit="cover" accessibilityLabel={`Page ${i + 1}`} />
      ))}
    </ScrollView>
  ) : null;

  if (phase === 'start' && opening) {
    return (
      <Screen>
        <Body muted style={{ textAlign: 'center', marginTop: space.xl }}>
          {go === 'photos' ? 'Opening your photos…' : 'Opening the camera…'}
        </Body>
      </Screen>
    );
  }

  if (phase === 'start') {
    return (
      <Screen>
        <Title>Scan your sheet</Title>
        <Body muted>{canScan() ? 'Lay each page flat in good light. The camera finds the edges for you.' : 'Choose a clear photo of each page, taken in good light.'}</Body>
        {canScan() ? <Button title="Scan with camera" onPress={() => add('scan')} /> : null}
        <Button title="Choose photos I already took" kind={canScan() ? 'secondary' : 'primary'} onPress={() => add('photos')} />
      </Screen>
    );
  }

  if (phase === 'held' && held) {
    const n = held.all.length;
    return (
      <Screen
        footer={
          <>
            <Button title="Try again" onPress={() => readPages(held.all, held.keep)} />
            <Button title={result ? 'Leave out the new page' : 'Use a different photo'} kind="plain" onPress={dropHeld} />
          </>
        }>
        {thumbs}
        <Title>{held.offline ? 'You’re offline' : 'We couldn’t read it yet'}</Title>
        {held.offline ? null : <Body>{held.message}</Body>}
        <Body>
          {held.offline ? 'Connect to the internet, then tap Try again. ' : ''}
          {n === 1 ? 'Your photo stays' : 'Your photos stay'} here while this screen is open.
        </Body>
      </Screen>
    );
  }

  if (phase === 'unreadable') {
    return (
      <Screen
        footer={
          <>
            <Button title="Try again" onPress={() => add(canScan() ? 'scan' : 'photos', [])} />
            {tries >= 2 ? <Button title="Choose a photo instead" kind="plain" onPress={() => add('photos', [])} /> : null}
          </>
        }>
        <Title>We couldn’t read this page</Title>
        {why ? (
          <Notice title="What we saw" kind="warn">
            {why}
          </Notice>
        ) : null}
        <Body>Tilt the {DEVICE} a little so the light isn’t on the paper, hold it steady, then try again.</Body>
      </Screen>
    );
  }

  if (phase === 'reading' || !result) {
    return (
      <Screen>
        <Reading
          pages={pages}
          onCancel={() => {
            readId.current++;
            setPages([]);
            setPhase('start');
          }}
        />
      </Screen>
    );
  }

  if (phase === 'notplan') {
    return (
      <Screen footer={<Button title="Try a different page" onPress={() => add(canScan() ? 'scan' : 'photos', [])} />}>
        {thumbs}
        <Title>This doesn’t look like an exercise sheet</Title>
        <Body muted>{result.reason ?? "We couldn't find any exercises on it."}</Body>
      </Screen>
    );
  }

  // P06 · Check the numbers: one question per screen; the app never guesses a number.
  if (phase === 'question') {
    const item = result.questions[q];
    const ex = item.exerciseIndex != null ? result.exercises[item.exerciseIndex] : null;
    const name = ex ? (lib?.[ex.libraryId ?? '']?.name ?? ex.sheetName) : null;
    const pickAnswer = (o: string) => {
      setAnswers((a) => ({ ...a, [q]: o }));
      if (q + 1 < result.questions.length) setQ(q + 1);
      else setPhase('check');
    };
    return (
      <Screen
        footer={
          <Body muted style={{ textAlign: 'center' }}>
            The app never guesses a number. You can change any answer later.
          </Body>
        }>
        <Body muted style={{ fontWeight: '700', letterSpacing: 0.5 }}>
          QUESTION {q + 1} OF {result.questions.length}
        </Body>
        {name ? <Title>{name}</Title> : null}
        <Body>{item.question}</Body>
        <Body muted>Tap the one your PT meant:</Body>
        {item.options
          .filter((o) => !isUnsure(o))
          .map((o) => (
            <Pressable
              key={o}
              accessibilityRole="button"
              onPress={() => pickAnswer(o)}
              style={[styles.answer, { borderColor: answers[q] === o ? c.accent : c.border, backgroundColor: c.surface }]}>
              <Body style={{ fontWeight: '600', fontSize: 19 }}>
                {o.trim().toLowerCase() === 'each' ? 'Each side' : o.charAt(0).toUpperCase() + o.slice(1)}
              </Body>
            </Pressable>
          ))}
        <Button title="I’m not sure. Ask my PT" kind="plain" onPress={() => pickAnswer(NOT_SURE)} />
        {q > 0 ? <Button title="Back" kind="plain" onPress={() => setQ(q - 1)} /> : null}
      </Screen>
    );
  }

  // P07 · Check your plan.
  const missing = result.totalPages && result.totalPages > pages.length ? result.totalPages - pages.length : 0;
  const norm = (n?: string | null) => (n ?? '').toLowerCase().replace(/[^a-z]/g, '');
  const differentPerson = !!plan?.patientName && !!result.patientName && norm(plan.patientName) !== norm(result.patientName);
  const draft = buildPlan(result, answers);
  const needsSide = draft.exercises.some((e) => e.side == null && !unsure(e));
  // Exercises that name a side suggest the answer for the ones that don't.
  const sidePick = side ?? usualSide(draft.exercises);
  const shown = sidePick ? { ...draft, exercises: draft.exercises.map((e) => (e.side == null && !unsure(e) ? { ...e, side: sidePick } : e)) } : draft;
  const rows = diffPlans(plan, shown);
  const from = [result.clinicName, result.therapistName].filter(Boolean).join(' · ');

  return (
    <Screen
      key="check"
      footer={
        <>
          <Button
            title={plan ? 'Update my plan' : 'This matches my sheet'}
            onPress={save}
            disabled={draft.exercises.length === 0 || (needsSide && !sidePick)}
          />
          <Button title="Scan again" kind="plain" onPress={() => add(canScan() ? 'scan' : 'photos', [])} />
        </>
      }>
      {thumbs}
      <Title>{plan ? 'Here’s what changed' : 'Check your plan'}</Title>
      {from ? <Body muted>From your sheet · {from}</Body> : null}
      {plan && differentPerson ? (
        <Notice title="This sheet may be for someone else" kind="warn">
          <Body>{`Your plan is for ${plan.patientName}, but this sheet says ${result.patientName}. Saving replaces your whole plan. Check it’s your sheet first.`}</Body>
        </Notice>
      ) : null}

      {missing ? (
        <Notice title={`This sheet has ${result.totalPages} pages`} kind="warn">
          <Body>Scan the other {missing === 1 ? 'page' : `${missing} pages`} so nothing is left out.</Body>
          <Button title="Scan the next page" kind="secondary" onPress={() => add(canScan() ? 'scan' : 'photos')} />
        </Notice>
      ) : null}

      {needsSide ? (
        <Card>
          <Heading>Which side is this plan for?</Heading>
          {usualSide(draft.exercises) ? (
            <Body muted style={{ fontSize: 15 }}>
              Some exercises don’t say. The others say this side, so it’s picked. Change it if that’s wrong.
            </Body>
          ) : null}
          <View style={styles.chips} accessibilityRole="radiogroup">
            {(['left', 'right', 'both'] as Side[]).map((s) => {
              const on = sidePick === s;
              return (
                <Pressable
                  key={s}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  onPress={() => setSide(s)}
                  style={[styles.chip, { backgroundColor: on ? c.accent : c.accentSubtle }]}>
                  <Body style={{ color: on ? c.onAccent : c.accent, fontWeight: '600' }}>{s[0].toUpperCase() + s.slice(1)}</Body>
                </Pressable>
              );
            })}
          </View>
        </Card>
      ) : null}

      {rows.map(({ exercise: e, change }) => {
        const ex = lib?.[e.libraryId ?? ''];
        const known = !!ex;
        const dose = [
          doseLabel(e) || e.doseAsWritten,
          e.timesPerDay ? (e.timesPerDay === 1 ? 'once a day' : e.timesPerDay === 2 ? 'twice a day' : `${e.timesPerDay} times a day`) : null,
        ]
          .filter(Boolean)
          .join(' · ');
        return (
          <Card key={e.key + change} style={change === 'removed' ? { opacity: 0.6 } : undefined}>
            <View style={styles.row}>
              <Thumb exercise={ex} side={e.side} />
              <View style={{ flex: 1, gap: 4 }}>
                <Body style={{ fontWeight: '600', textDecorationLine: change === 'removed' ? 'line-through' : 'none' }}>{ex?.name ?? e.sheetName}</Body>
                <Body muted aloud={doseAloud(dose).replace(' · ', ', ')} style={{ fontSize: 15 }}>
                  {dose}
                </Body>
                {plan ? <Badge label={CHANGE[change].label} kind={CHANGE[change].kind} /> : null}
                {!known && change !== 'removed' ? <Badge label="Ask your PT · no film yet" kind="warn" /> : null}
              </View>
            </View>
            {!known && change !== 'removed' ? (
              <Body muted style={{ fontSize: 15 }}>
                We’ll keep the name exactly as written: “{e.sheetName}”. Bring it up at your next visit.
              </Body>
            ) : null}
            {e.notes ? (
              <Body muted style={{ fontSize: 15 }}>
                {e.notes}
              </Body>
            ) : null}
          </Card>
        );
      })}

      {result.otherNotes.length ? (
        <Notice title="Also on your sheet">
          {result.otherNotes.map((n) => (
            <Bullet key={n}>{n}</Bullet>
          ))}
        </Notice>
      ) : null}
      {result.aftercareNotes?.length ? (
        <Notice title="After each session">
          {result.aftercareNotes.map((n) => (
            <Bullet key={n}>{n}</Bullet>
          ))}
        </Notice>
      ) : null}
      {result.safetyNotes.length ? (
        <Notice title="Precautions from your PT" kind="warn">
          {result.safetyNotes.map((n) => (
            <Bullet key={n}>{n}</Bullet>
          ))}
        </Notice>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  thumb: { width: 72, height: 96, borderRadius: radius.sm, borderWidth: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: radius.pill },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  answer: { borderWidth: 2, borderRadius: radius.md, padding: space.md, alignItems: 'center', borderCurve: 'continuous' },
});
