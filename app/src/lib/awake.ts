// Android only: keeps the count and the voice going when the phone is locked or another app is open.
// The iPhone does this by itself, through its background audio mode. See modules/session-awake.
import { requireOptionalNativeModule } from 'expo';
import { AppRegistry, Platform } from 'react-native';

type SessionAwake = { start(title: string, text: string): Promise<void>; stop(): Promise<void> };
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
