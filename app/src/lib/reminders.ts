// Daily session reminders at the patient's chosen times. Local notifications only; nothing leaves the phone.
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

// Android: every notification belongs to a channel, which the patient sees in the phone's settings. No sound, like the
// iPhone. The channel has to exist before Android will ask for permission.
const CHANNEL = 'reminders';
const onChannel = Platform.OS === 'android' ? { channelId: CHANNEL } : null;
async function askPermission() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Session reminders',
      // eslint-disable-next-line import/namespace -- it is exported; the rule can't read the compiled enum
      importance: Notifications.AndroidImportance.DEFAULT,
      sound: null,
      enableVibrate: false,
    });
  }
  return Notifications.requestPermissionsAsync();
}

/** "8:00 am" -> { hour: 8, minute: 0 } */
export function parseTime(t: string) {
  const m = /^(\d{1,2}):(\d{2})\s*(am|pm)$/i.exec(t.trim());
  if (!m) return null;
  let hour = Number(m[1]) % 12;
  if (m[3].toLowerCase() === 'pm') hour += 12;
  return { hour, minute: Number(m[2]) };
}

const minutesOf = (t: string) => {
  const at = parseTime(t);
  return at ? at.hour * 60 + at.minute : 0;
};

/** Session 1 is the first of the day, whichever row the patient changed. */
export const inOrder = (times: string[]) => [...times].sort((a, b) => minutesOf(a) - minutesOf(b));

/** Cancels the daily session reminders. `all` also cancels the trial reminder (Erase and start over). */
export async function cancelReminders(all = false) {
  if (all) return Notifications.cancelAllScheduledNotificationsAsync();
  const list = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(list.filter((n) => n.identifier !== 'trial-ending').map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
}

/** Returns false when the patient said no to notifications. */
export async function scheduleReminders(times: string[]): Promise<boolean> {
  const perm = await askPermission();
  if (!perm.granted) return false;
  await cancelReminders();
  for (const [i, t] of times.entries()) {
    const at = parseTime(t);
    if (!at) continue;
    await Notifications.scheduleNotificationAsync({
      content: { title: `Session ${i + 1} of ${times.length}`, body: 'Your exercises are ready when you are.' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, ...at, ...onChannel },
    });
  }
  return true;
}

/**
 * Without Android's "Alarms & reminders" permission a reminder is only approximate, and Samsung holds it back for as long
 * as it keeps the app frozen: 7 of 7 came late on a Galaxy A16, up to 16 hours. Always true on the iPhone.
 */
export async function canRemindOnTime() {
  return (await Notifications.getExactAlarmPermissionsAsync()).granted;
}

/** Opens the settings screen for that permission; carries on when the patient comes back, with what they chose. */
export async function askToRemindOnTime() {
  return (await Notifications.requestExactAlarmPermissionsAsync()).granted;
}

/**
 * Android forgets an app's alarms when the app is force stopped, which some phones also do to save battery. The list of
 * reminders survives, so set each one again when the app opens. It also moves them to the right hour after travel.
 */
export async function restoreReminders() {
  if (Platform.OS !== 'android') return;
  for (const { identifier, content, trigger } of await Notifications.getAllScheduledNotificationsAsync()) {
    const { title, body } = content;
    if (trigger && 'type' in trigger && trigger.type === 'daily') {
      const { hour, minute } = trigger;
      await Notifications.scheduleNotificationAsync({
        identifier,
        content: { title, body },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, ...onChannel },
      });
    } else if (trigger && 'type' in trigger && trigger.type === 'date') {
      const { value } = trigger as unknown as { value: number }; // what Android gives back; the library's types miss it
      // Android can deliver up to an hour late, and one whose time has passed would be dropped here. Still listed means it
      // hasn't been shown, so show it now. After half a day its "in 2 days" is no longer true.
      const late = Date.now() - value;
      if (late > 12 * 3600000) continue;
      await Notifications.scheduleNotificationAsync({
        identifier,
        content: { title, body },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: late > 0 ? Date.now() + 5000 : value, ...onChannel },
      });
    }
  }
}

const SLOT_TIMES = ['8:00 am', '10:30 am', '1:00 pm', '3:30 pm', '6:00 pm', '8:00 pm'];

/** Suggested times spread over the day, as in the test build. */
export function suggestedTimes(n: number): string[] {
  if (n <= 1) return ['8:00 am'];
  if (n === 2) return ['8:00 am', '6:00 pm'];
  if (n === 3) return ['8:00 am', '1:00 pm', '6:00 pm'];
  return SLOT_TIMES.slice(0, Math.min(n, SLOT_TIMES.length));
}

/** 10 am, 2 days before the trial ends. */
export function trialReminderDay(ends: Date) {
  const at = new Date(ends);
  at.setDate(at.getDate() - 2);
  at.setHours(10, 0, 0, 0);
  return at;
}

/** For when the trial was cancelled or replaced: "Then $7.99 / month" would no longer be true. */
export async function cancelTrialReminder() {
  await Notifications.cancelScheduledNotificationAsync('trial-ending');
}

/**
 * One reminder 2 days before a free trial ends, as the paywall promises. Kept apart from the daily reminders.
 * Returns false when none was set: the patient said no to notifications, or that day has passed.
 */
export async function scheduleTrialReminder(ends: Date, price: string): Promise<boolean> {
  const at = trialReminderDay(ends);
  if (at.getTime() <= Date.now()) return false;
  const perm = await askPermission();
  if (!perm.granted) return false;
  await Notifications.scheduleNotificationAsync({
    identifier: 'trial-ending',
    content: { title: 'Your free week ends in 2 days', body: `Then ${price}. Keep going, or cancel any time in Settings.` },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, ...onChannel },
  });
  return true;
}
