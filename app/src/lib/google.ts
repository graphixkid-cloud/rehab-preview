// Sign in with Google, Android only. See modules/google-sign-in.
import { requireOptionalNativeModule } from 'expo';
import { Alert, Platform } from 'react-native';

import { startSession } from './api';
import type { Session } from './store';

/** The "web" client in Google Cloud (project mendpace-purchases). Public: the server only accepts tokens made for it. */
const CLIENT_ID = '585716059322-p8kc3i2b2pgqccettt3c16ggeh5vdgrc.apps.googleusercontent.com';

type GoogleSignIn = { signIn(serverClientId: string): Promise<{ idToken: string; name: string | null } | null>; signOut(): Promise<void> };
const native = Platform.OS === 'android' ? requireOptionalNativeModule<GoogleSignIn>('GoogleSignIn') : null;

/** Shows Google's account sheet. Null when the patient closes it, or after an alert when it didn't work. */
export async function googleSession(): Promise<Session | null> {
  try {
    if (!native) throw new Error('Google sign-in isn’t available on this phone.');
    const google = await native.signIn(CLIENT_ID);
    if (!google) return null;
    const s = await startSession(google.idToken, 'google');
    return { token: s.token, expiresAt: s.expiresAt, userId: s.userId, name: google.name, kind: 'google' };
  } catch (e) {
    const { code, message } = e as { code?: string; message: string };
    if (code === 'ERR_NO_ACCOUNT') Alert.alert('Google didn’t answer', 'Try again. If this phone has no Google account, add one in its settings first.');
    else if (code === 'ERR_SIGN_IN') Alert.alert('Couldn’t sign in', 'Google sign-in didn’t work. Check your connection and try again.');
    else Alert.alert('Couldn’t sign in', code === 'offline' ? 'You’re offline. Connect to the internet and try again.' : message);
    return null;
  }
}

export function googleSignOut() {
  native?.signOut().catch(() => {});
}
