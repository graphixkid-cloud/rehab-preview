// Android only: keeps the count and the voice going when the phone is locked or another app is open.
// The iPhone does this by itself, through its background audio mode. See modules/session-awake.
import { requireOptionalNativeModule } from 'expo';
import { AppRegistry, Platform } from 'react-native';

type SessionAwake = { start(title: string, text: string): Promise<void>; stop(): Promise<void>; wait(ms: number): Promise<void>; setDarkButtonBar(dark: boolean): Promise<void>; setNightMode(choice: 'system' | 'light' | 'dark'): Promise<void> };
const native = Platform.OS === 'android' ? requireOptionalNativeModule<SessionAwake>('SessionAwake') : null;

// Never finishes by itself: while it runs, React Native keeps JS timers going with the screen off. stop() ends it.
if (native) AppRegistry.registerHeadlessTask('MendPaceSession', () => () => new Promise<void>(() => {}));

/** Call it at the start of every exercise; it's fine to call again while running. */
export function stayAwake() {
  native?.start('Session in progress', 'Tap to go back to your exercises.').catch((e) => console.warn('stayAwake', e));
}

export function letSleep() {
  native?.stop().catch(() => {});
}

/** setTimeout for the count and the voice. Samsung stops JS timers when another app is in front, so Android's own clock is used there. */
export const wait = (ms: number) => native?.wait(ms) ?? new Promise<void>((r) => setTimeout(r, ms));

/** setInterval that also keeps going in another app. Returns what stops it. */
export function every(ms: number, tick: () => void) {
  if (!native) {
    const id = setInterval(tick, ms);
    return () => clearInterval(id);
  }
  let on = true;
  (async () => {
    while (on) {
      await wait(ms);
      if (on) tick();
    }
  })();
  return () => {
    on = false;
  };
}

/** The phone's own Back/Home bar follows the app's colors. Android only: the iPhone has no such bar. */
export function setDarkButtonBar(dark: boolean) {
  native?.setDarkButtonBar(dark).catch((e) => console.warn('setDarkButtonBar', e));
}

/** Tells Android the Appearance choice, so its own pop-ups match from the moment the app opens. */
export function setNightMode(choice: 'system' | 'light' | 'dark') {
  native?.setNightMode(choice).catch((e) => console.warn('setNightMode', e));
}
