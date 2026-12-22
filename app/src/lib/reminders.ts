// Daily session reminders at the patient's chosen times. Local notifications only; nothing leaves the phone.
import * as Notifications from 'expo-notifications';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

/** "8:00 am" -> { hour: 8, minute: 0 } */
export function parseTime(t: string) {
  const m = /^(\d{1,2}):(\d{2})\s*(am|pm)$/i.exec(t.trim());
  if (!m) return null;
  let hour = Number(m[1]) % 12;
  if (m[3].toLowerCase() === 'pm') hour += 12;
  return { hour, minute: Number(m[2]) };
}

export async function cancelReminders() {
  await Notifications.cancelAllScheduledNotificationsAsync();
}

/** Returns false when the patient said no to notifications. */
export async function scheduleReminders(times: string[]): Promise<boolean> {
  const perm = await Notifications.requestPermissionsAsync();
  if (!perm.granted) return false;
  await cancelReminders();
  for (const [i, t] of times.entries()) {
    const at = parseTime(t);
    if (!at) continue;
    await Notifications.scheduleNotificationAsync({
      content: { title: `Session ${i + 1} of ${times.length}`, body: 'Your exercises are ready when you are.' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, ...at },
    });
  }
  return true;
}

const SLOT_TIMES = ['8:00 am', '10:30 am', '1:00 pm', '3:30 pm', '6:00 pm', '8:00 pm'];

/** Suggested times spread over the day, as in the test build. */
export function suggestedTimes(n: number): string[] {
  if (n <= 1) return ['8:00 am'];
  if (n === 2) return ['8:00 am', '6:00 pm'];
  if (n === 3) return ['8:00 am', '1:00 pm', '6:00 pm'];
  return SLOT_TIMES.slice(0, Math.min(n, SLOT_TIMES.length));
}
