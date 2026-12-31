// "Your day": how many short sessions, why (from the sheet), suggested times and optional reminders.
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActionSheetIOS, Alert, Pressable, StyleSheet, Switch, View } from 'react-native';

import { ChoiceSheet } from '@/components/choice-sheet';
import { Body, Button, Card, Heading, Screen, Title } from '@/components/ui';
import { currentAccess, stillBilling, type Access } from '@/lib/access';
import { useLibrary } from '@/lib/library';
import { dueOn, plural, sessionExercises, sessionsPerDay, type PlanExercise } from '@/lib/plan';
import { loadProducts, testMode } from '@/lib/purchases';
import { askToRemindOnTime, cancelReminders, canRemindOnTime, inOrder, restoreReminders, scheduleReminders, scheduleTrialReminder, suggestedTimes } from '@/lib/reminders';
import { useStore } from '@/lib/store';
import { ANDROID, DEVICE, DEVICE_NAME, radius, space, usePalette } from '@/theme';

const CHOICES = ['6:00 am', '7:00 am', '8:00 am', '9:00 am', '10:30 am', '12:00 pm', '1:00 pm', '3:30 pm', '5:00 pm', '6:00 pm', '7:30 pm', '9:00 pm'];

function why(list: PlanExercise[]) {
  const freq = new Map<number, number>();
  for (const e of list) freq.set(e.timesPerDay ?? 2, (freq.get(e.timesPerDay ?? 2) ?? 0) + 1);
  const parts = [...freq.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([t, n]) => `${plural(n, 'exercise')} ${t === 1 ? 'once' : t === 2 ? 'twice' : `${t} times`} a day`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
}

/** Android only: true when the patient has just allowed reminders at the exact time. */
async function offerOnTime() {
  if (await canRemindOnTime()) return false;
  const yes = await new Promise<boolean>((answer) =>
    Alert.alert(
      'Get reminders on time?',
      `Your ${DEVICE} can hold reminders back for hours while MendPace is closed. To get them on time, turn on the switch on the next screen, then come back here.`,
      [
        { text: 'Not now', style: 'cancel', onPress: () => answer(false) },
        { text: 'Open settings', onPress: () => answer(true) },
      ],
      { cancelable: true, onDismiss: () => answer(false) },
    ),
  );
  return yes && askToRemindOnTime();
}

/** The free-week reminder can't be set at purchase when notifications are off, so set it once they're allowed. */
async function remindOfTrial(access: Access) {
  const billing = stillBilling(currentAccess(access, testMode));
  if (billing?.kind !== 'trial' || !billing.until) return;
  const price = (await loadProducts()).find((p) => p.id === 'monthly')?.price;
  if (price) await scheduleTrialReminder(new Date(billing.until), price);
}

// P13 · Reminders. After the first session it is part of setup; later it opens from Settings.
export default function Day() {
  const { first } = useLocalSearchParams<{ first?: string }>();
  const c = usePalette();
  const lib = useLibrary();
  const { plan, prefs, access, setPrefs } = useStore();
  const list = plan ? dueOn(plan) : [];
  const n = sessionsPerDay(list);
  const [times, setTimes] = useState(prefs.times.length === n ? inOrder(prefs.times) : suggestedTimes(n));
  const [remind, setRemind] = useState(first ? true : prefs.reminders);

  const [picking, setPicking] = useState<number | null>(null); // Android only

  function pick(k: number) {
    if (ANDROID) return setPicking(k);
    ActionSheetIOS.showActionSheetWithOptions({ title: `Session ${k + 1}`, options: [...CHOICES, 'Cancel'], cancelButtonIndex: CHOICES.length }, (i) => {
      if (i < CHOICES.length) setTime(k, i);
    });
  }

  function setTime(k: number, i: number) {
    setTimes((t) => inOrder(t.map((x, j) => (j === k ? CHOICES[i] : x))));
  }

  async function done() {
    let reminders = remind;
    if (remind && !(await scheduleReminders(times))) {
      reminders = false;
      Alert.alert('Reminders are off', `To get reminders, allow notifications for MendPace in your ${DEVICE_NAME} Settings.`);
    }
    if (!reminders) await cancelReminders();
    await setPrefs({ times, reminders, dayDone: true });
    // Reminders set before the permission was given stay approximate, so set them all again, the free-week one too.
    if (reminders && (await offerOnTime().catch(() => false))) await restoreReminders().catch(() => {});
    // Not waited for: the price may have to come from the store.
    if (reminders) remindOfTrial(access).catch(() => {});
    if (first) router.replace('/share');
    else router.back();
  }

  return (
    <Screen footer={<Button title={first ? 'Continue' : 'Done'} onPress={done} />}>
      <Title>When should we remind you?</Title>
      <Body>
        Your sheet has <Body style={{ fontWeight: '700' }}>{plural(n, 'session')} a day</Body> ({why(list)}). Pick times that fit your day. Each reminder is one
        quiet notification.
      </Body>
      <Card>
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Body style={{ fontWeight: '600' }}>Remind me</Body>
            <Body muted>A quiet notification at each time.</Body>
          </View>
          <Switch value={remind} onValueChange={setRemind} trackColor={{ true: c.accent }} thumbColor={ANDROID ? '#fff' : undefined} accessibilityLabel="Remind me" />
        </View>
      </Card>
      {times.map((t, k) => (
        <Card key={k}>
          <View style={styles.row}>
            <Heading style={{ flex: 1 }}>Session {k + 1}</Heading>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Session ${k + 1} time, ${t}. Change`}
              onPress={() => pick(k)}
              style={[styles.time, { backgroundColor: c.accentSubtle }]}>
              <Body style={{ color: c.accent, fontWeight: '600' }}>{t}</Body>
            </Pressable>
          </View>
          <Body muted>
            {sessionExercises(list, k, n)
              .map((e) => lib?.[e.libraryId ?? '']?.name ?? e.sheetName)
              .join(', ')}
          </Body>
        </Card>
      ))}
      <Body muted>{remind ? `Next, your ${DEVICE} asks once to allow notifications. ` : ''}Times are a guide. A missed session isn’t counted against you.</Body>
      {ANDROID ? (
        <ChoiceSheet
          title={`Session ${(picking ?? 0) + 1}`}
          options={CHOICES}
          selected={picking == null ? undefined : times[picking]}
          visible={picking != null}
          onClose={() => setPicking(null)}
          onPick={(i) => {
            if (picking != null) setTime(picking, i);
            setPicking(null);
          }}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  time: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.pill },
});
