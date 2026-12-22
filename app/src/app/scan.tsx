// Scan → read → review → save. The patient checks what was read before it becomes their plan,
// and answers anything the reader wasn't sure about instead of the app guessing.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Thumb } from '@/components/demo';
import { Badge, Body, Button, Card, Heading, Notice, Screen, Title, Bullet } from '@/components/ui';
import { ApiError, readSheet } from '@/lib/api';
import { useLibrary } from '@/lib/library';
import { buildPlan, diffPlans, doseLabel, type Change, type SheetResult } from '@/lib/plan';
import { canScan, pickPhotos, scanPages, type Page } from '@/lib/scan';
import { useStore } from '@/lib/store';
import { radius, space, usePalette } from '@/theme';

const MAX_PAGES = 4;
type Phase = 'start' | 'reading' | 'result';

const CHANGE: Record<Change, { label: string; kind: 'ok' | 'warn' | 'bad' | 'info' }> = {
  new: { label: 'New', kind: 'ok' },
  changed: { label: 'Changed', kind: 'warn' },
  same: { label: 'Same as before', kind: 'info' },
  removed: { label: 'Removed', kind: 'bad' },
};

export default function Scan() {
  const c = usePalette();
  const lib = useLibrary();
  const { session, plan, savePlan, signOut, prefs } = useStore();
  const [phase, setPhase] = useState<Phase>('start');
  const [pages, setPages] = useState<Page[]>([]);
  const [result, setResult] = useState<SheetResult | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});

  async function add(source: 'scan' | 'photos') {
    try {
      const room = MAX_PAGES - pages.length;
      const more = source === 'scan' ? (await scanPages()).slice(0, room) : await pickPhotos(room);
      if (!more.length) return;
      const all = [...pages, ...more];
      setPages(all);
      if (!(await read(all))) setPages(pages);
    } catch (e) {
      Alert.alert("Couldn't open the camera", (e as Error).message);
    }
  }

  /** Reads all pages together, so a 2-page sheet becomes one plan. Returns false when it failed. */
  async function read(all: Page[]): Promise<boolean> {
    if (!session) return false;
    setPhase('reading');
    try {
      const r = await readSheet(session.token, all.map((p) => p.image));
      setResult(r);
      setAnswers({});
      setPhase('result');
      return true;
    } catch (e) {
      setPhase(result ? 'result' : 'start');
      const err = e as ApiError;
      if (err.code === 'signed_out') {
        Alert.alert('Please sign in again', err.message, [{ text: 'OK', onPress: signOut }]);
      } else {
        Alert.alert("Couldn't read the sheet", err.message);
      }
      return false;
    }
  }

  function startOver() {
    setPages([]);
    setResult(null);
    setPhase('start');
  }

  async function save() {
    if (!result) return;
    await savePlan(buildPlan(result, answers));
    router.back();
    // First plan, or a new sheet changes how many sessions a day: show "Your day".
    if (!prefs.dayDone || !plan) router.push('/day');
  }

  const thumbs = pages.length ? (
    <ScrollView horizontal contentContainerStyle={{ gap: space.sm }} showsHorizontalScrollIndicator={false}>
      {pages.map((p, i) => (
        <Image key={p.uri} source={p.uri} style={[styles.thumb, { borderColor: c.border }]} contentFit="cover" accessibilityLabel={`Page ${i + 1}`} />
      ))}
    </ScrollView>
  ) : null;

  if (phase === 'start') {
    return (
      <Screen>
        <Title>Add your exercise sheet</Title>
        <Body muted>Lay the sheet flat in good light. The camera finds the edges for you. Scan every page.</Body>
        {plan ? (
          <Notice title="Updating your plan">
            You’ll see what changed before anything replaces your current plan.
          </Notice>
        ) : null}
        {canScan() ? <Button title="Scan with camera" onPress={() => add('scan')} /> : null}
        <Button title="Choose photos I already took" kind={canScan() ? 'secondary' : 'primary'} onPress={() => add('photos')} />
      </Screen>
    );
  }

  if (phase === 'reading' || !result) {
    return (
      <Screen>
        {thumbs}
        <View style={{ alignItems: 'center', gap: space.md, marginTop: space.xl }}>
          <ActivityIndicator size="large" color={c.accent} />
          <Heading>Reading your sheet…</Heading>
          <Body muted style={{ textAlign: 'center' }}>
            This takes about 15 seconds. Handwriting and checkmarks are read too.
          </Body>
        </View>
      </Screen>
    );
  }

  if (result.kind === 'not_a_plan') {
    return (
      <Screen footer={<Button title="Try a different page" onPress={startOver} />}>
        {thumbs}
        <Title>This doesn’t look like an exercise sheet</Title>
        <Body muted>{result.reason ?? "We couldn't find any exercises on it."}</Body>
      </Screen>
    );
  }

  const missing = result.totalPages && result.totalPages > pages.length ? result.totalPages - pages.length : 0;
  const draft = buildPlan(result, answers);
  const rows = diffPlans(plan, draft);
  const open = result.questions.filter((q, i) => !answers[i]).length;

  return (
    <Screen
      footer={
        <>
          <Button title={plan ? 'Update my plan' : 'Save my plan'} onPress={save} disabled={draft.exercises.length === 0} />
          <Button title="Start over" kind="plain" onPress={startOver} />
        </>
      }>
      {thumbs}
      <Title>{plan ? 'Here’s what changed' : 'Here’s your plan'}</Title>
      <Body muted>
        Check it against your sheet. {result.patientName ? `Sheet for ${result.patientName}. ` : ''}
        {draft.exercises.length} exercises.
      </Body>

      {missing ? (
        <Notice title={`This sheet has ${result.totalPages} pages`} kind="warn">
          <Body>Scan the other {missing === 1 ? 'page' : `${missing} pages`} so nothing is left out.</Body>
          <Button title="Scan the next page" kind="secondary" onPress={() => add(canScan() ? 'scan' : 'photos')} />
        </Notice>
      ) : null}

      {result.questions.map((q, i) => (
        <Card key={q.question + i} style={{ borderColor: answers[i] ? c.border : c.warn }}>
          <Badge label="Please check" kind="warn" />
          <Body style={{ fontWeight: '600' }}>{q.question}</Body>
          <View style={styles.chips}>
            {[...q.options, 'Not sure, ask my PT'].map((o) => {
              const on = answers[i] === o;
              return (
                <Pressable
                  key={o}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  onPress={() => setAnswers((a) => ({ ...a, [i]: o }))}
                  style={[styles.chip, { backgroundColor: on ? c.accent : c.accentSubtle }]}>
                  <Body style={{ color: on ? c.onAccent : c.accent, fontWeight: '600', fontSize: 15 }}>{o}</Body>
                </Pressable>
              );
            })}
          </View>
        </Card>
      ))}
      {open ? <Body muted>{open === 1 ? 'One question' : `${open} questions`} above. You can still save and answer later with your PT.</Body> : null}

      {rows.map(({ exercise: e, change }) => {
        const ex = lib?.[e.libraryId ?? ''];
        return (
          <Card key={e.key + change} style={change === 'removed' ? { opacity: 0.6 } : undefined}>
            <View style={styles.row}>
              <Thumb exercise={ex} />
              <View style={{ flex: 1, gap: 4 }}>
                <Body style={{ fontWeight: '600', textDecorationLine: change === 'removed' ? 'line-through' : 'none' }}>
                  {ex?.name ?? e.sheetName}
                </Body>
                <Badge label={CHANGE[change].label} kind={CHANGE[change].kind} />
              </View>
            </View>
            <Body>{doseLabel(e) || e.doseAsWritten}</Body>
            <Body muted style={{ fontSize: 15 }}>
              On the sheet: “{e.sheetName}”, {e.doseAsWritten}
            </Body>
            {e.notes ? <Body muted style={{ fontSize: 15 }}>{e.notes}</Body> : null}
            {!e.libraryId && change !== 'removed' ? <Badge label="New to MendPace: no demo yet" kind="warn" /> : null}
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
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
