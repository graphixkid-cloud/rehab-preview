// App state: who is signed in, the saved plan, finished sessions and access (trial or paid).
// Everything is kept on the phone so sessions work offline.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, AppState } from 'react-native';

import { currentAccess, stillBilling, type Access } from './access';
import { deleteAccount as eraseOnServer, deviceSession, syncPlan, type ApiError } from './api';
import { mergeIn, NOTHING, outgoing, savedAfter } from './backup';
import { googleSignOut } from './google';
import { checkAccess, forgetUser, identify, startPurchases, testMode } from './purchases';
import type { Pace } from './pacing';
import { cancelReminders, cancelTrialReminder, restoreReminders } from './reminders';
import { todayKey, type Plan } from './plan';
import { applyAppearance, DEVICE, type AppearanceChoice } from '@/theme';

export type Session = { token: string; userId: string; name: string | null; expiresAt: number; kind: 'device' | 'apple' | 'google' | 'dev' };

/** A real account, the kind purchases are tied to. Not the no-account token of a phone, and not the test account. */
export const hasAccount = (s: Session | null) => s?.kind === 'apple' || s?.kind === 'google';
/** Sessions whose plan is also kept on the server. The simulator's test account too, so this can be tried there. */
const backsUp = (s: Session | null): s is Session => hasAccount(s) || s?.kind === 'dev';
export type SessionLog = { date: string; at: string; done: number; started?: number; skipped: number; painBefore: number | null; painAfter: number | null };

export type Demonstrator = 'w' | 'm';
export type Prefs = {
  demonstrator: Demonstrator;
  whoDone: boolean;
  dayDone: boolean;
  times: string[];
  reminders: boolean;
  pace: Pace;
  voice: boolean;
  appearance: AppearanceChoice;
  /** After the first session: asked to save the plan with an account (P12), reminders (P13), sharing with the PT (P14). */
  accountAsked: boolean;
  /** Asked once more after session 3, if they still have no account. */
  accountAskedAgain: boolean;
  shareAsked: boolean;
  shareEmail: string | null;
};
const DEFAULT_PREFS: Prefs = { demonstrator: 'w', whoDone: false, dayDone: false, times: [], reminders: false, pace: 'normal', voice: true, appearance: 'system', accountAsked: false, accountAskedAgain: false, shareAsked: false, shareEmail: null };

type State = {
  ready: boolean;
  prefs: Prefs;
  session: Session | null;
  plan: Plan | null;
  logs: SessionLog[];
  access: Access;
  /** Whether the account has everything that's on this phone. */
  backedUp: boolean;
};

type Actions = {
  /** False when the patient kept the plan of another account that is on this phone, or it couldn't be replaced. */
  signIn(s: Session): Promise<{ signedIn: boolean; hasPlan: boolean; reached: boolean }>;
  /** The current token, making a no-account one for this phone if needed. */
  ensureSession(): Promise<Session>;
  signOut(): Promise<void>;
  /** Erases what's saved with the account. The plan on this phone stays. Throws when the server can't be reached. */
  deleteAccount(): Promise<void>;
  savePlan(p: Plan): Promise<void>;
  logSession(l: SessionLog): Promise<void>;
  setAccess(a: Access): Promise<void>;
  setPrefs(p: Partial<Prefs>): Promise<void>;
  resetAll(): Promise<void>;
};

const Ctx = createContext<(State & Actions) | null>(null);
const K = { session: 'mendpace.session', plan: 'mendpace.plan', logs: 'mendpace.logs', access: 'mendpace.access', prefs: 'mendpace.prefs', owner: 'mendpace.owner' };

/** Signing in to one account must never mix in, or hand over, the plan of another. */
function askReplace() {
  return new Promise<boolean>((answer) =>
    Alert.alert(
      'This plan belongs to another account',
      `The plan on this ${DEVICE} was saved with a different account. Signing in replaces it here with the plan from this account.`,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => answer(false) },
        { text: 'Replace', style: 'destructive', onPress: () => answer(true) },
      ],
      { cancelable: true, onDismiss: () => answer(false) },
    ),
  );
}

/** Writes down what came from the account, and passes it on. */
function keep(before: State, after: State) {
  if (after.plan !== before.plan) AsyncStorage.setItem(K.plan, JSON.stringify(after.plan));
  if (after.logs !== before.logs) AsyncStorage.setItem(K.logs, JSON.stringify(after.logs));
  if (after.prefs !== before.prefs) AsyncStorage.setItem(K.prefs, JSON.stringify(after.prefs));
  return after;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ ready: false, prefs: DEFAULT_PREFS, session: null, plan: null, logs: [], access: { kind: 'none' }, backedUp: false });
  const live = useRef(state);
  useEffect(() => {
    live.current = state;
  }, [state]);

  const setAccess = useCallback(async (access: Access) => {
    setState((st) => ({ ...st, access }));
    await AsyncStorage.setItem(K.access, JSON.stringify(access));
    // A pass doesn't stop a trial from turning into Monthly, so the reminder stays until the trial is cancelled.
    if (stillBilling(access)?.kind !== 'trial') await cancelTrialReminder().catch(() => {});
  }, []);

  useEffect(() => {
    restoreReminders().catch(() => {});
    (async () => {
      const [rawSession, rawPlan, rawLogs, rawAccess, rawPrefs] = await Promise.all([
        SecureStore.getItemAsync(K.session),
        AsyncStorage.getItem(K.plan),
        AsyncStorage.getItem(K.logs),
        AsyncStorage.getItem(K.access),
        AsyncStorage.getItem(K.prefs),
      ]);
      let session: Session | null = rawSession ? JSON.parse(rawSession) : null;
      if (session && session.expiresAt * 1000 < Date.now()) session = null;
      if (session && !session.kind) session = { ...session, kind: session.userId === 'dev' ? 'dev' : 'apple' };
      const access: Access = rawAccess ? JSON.parse(rawAccess) : { kind: 'none' };
      const prefs: Prefs = { ...DEFAULT_PREFS, ...(rawPrefs ? JSON.parse(rawPrefs) : {}) };
      // Before the first screen is drawn (the launch animation still covers the app), so it never shows in the wrong colors.
      applyAppearance(prefs.appearance);
      setState({
        ready: true,
        prefs,
        session,
        plan: rawPlan ? JSON.parse(rawPlan) : null,
        logs: rawLogs ? JSON.parse(rawLogs) : [],
        access,
        backedUp: false,
      });
      // Signed in before plans were saved with the account.
      if (backsUp(session) && !(await AsyncStorage.getItem(K.owner))) await AsyncStorage.setItem(K.owner, session.userId);
      // After the saved access is in place: what Apple and RevenueCat say wins over it (a renewal, a refund, a lapse).
      startPurchases(setAccess);
      if (session && hasAccount(session)) identify(session.userId).then((a) => a && setAccess(a), () => {});
    })();
  }, [setAccess]);

  /** Brings this phone and the account's saved copy together. Throws when that didn't work. */
  const backUp = useCallback(async () => {
    const { session, ready } = live.current;
    if (!ready || !backsUp(session)) return;
    const mine = outgoing(live.current);
    try {
      const saved = await syncPlan(session.token, mine);
      if (live.current.session?.token !== session.token) return; // signed out or erased meanwhile
      setState((st) => {
        const next = keep(st, mergeIn(st, saved));
        return { ...next, backedUp: JSON.stringify(outgoing(next)) === JSON.stringify(mine) };
      });
    } catch (e) {
      // Too old, or the account was deleted on another phone. The plan stays here; signing in again saves it.
      if ((e as ApiError).status === 401 && live.current.session?.token === session.token) {
        await SecureStore.deleteItemAsync(K.session);
        setState((st) => ({ ...st, session: null, backedUp: false }));
      }
      throw e;
    }
  }, []);

  // After every change, once things are quiet for a moment, and when the app opens. Offline: again every minute.
  const { ready, session, plan, logs, prefs } = state;
  const token = backsUp(session) ? session.token : null;
  useEffect(() => {
    if (!ready || !token) return;
    let id: ReturnType<typeof setTimeout>;
    const attempt = (wait: number) => {
      id = setTimeout(() => backUp().catch(() => attempt(60000)), wait);
    };
    attempt(1500);
    return () => clearTimeout(id);
  }, [ready, token, plan, logs, prefs, backUp]);

  // Coming back to the app is when a renewal, or a purchase on another device, should show up.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active' || !ready) return;
      checkAccess().then((a) => a && setAccess(a), () => {});
      backUp().catch(() => {});
    });
    return () => sub.remove();
  }, [ready, setAccess, backUp]);

  const signIn = useCallback(async (s: Session) => {
    const here = live.current;
    const owner = await AsyncStorage.getItem(K.owner);
    const others = backsUp(s) && !!owner && owner !== s.userId && !!(here.plan || here.logs.length);
    if (others && !(await askReplace())) return { signedIn: false, hasPlan: !!here.plan, reached: true };
    const saved = backsUp(s) ? await syncPlan(s.token, others ? NOTHING : outgoing(here)).catch(() => null) : null;
    if (others && !saved) {
      Alert.alert('Couldn’t sign in', 'The plan from this account couldn’t be loaded. Check your connection and try again.');
      return { signedIn: false, hasPlan: !!here.plan, reached: false };
    }
    await SecureStore.setItemAsync(K.session, JSON.stringify(s));
    if (backsUp(s)) await AsyncStorage.setItem(K.owner, s.userId);
    if (hasAccount(s)) identify(s.userId).then((a) => a && setAccess(a), () => {});
    if (others) {
      await cancelReminders().catch(() => {});
      await AsyncStorage.multiRemove([K.plan, K.logs]);
    }
    setState((st) => {
      const mine = others ? { ...st, plan: null, logs: [], prefs: { ...DEFAULT_PREFS, appearance: st.prefs.appearance } } : st;
      return { ...(saved ? keep(mine, mergeIn(mine, saved)) : mine), session: s };
    });
    return { signedIn: true, hasPlan: !!(saved?.plan ?? (others ? null : here.plan)), reached: !!saved };
  }, [setAccess]);

  const ensureSession = useCallback(async () => {
    if (state.session) return state.session;
    const d = await deviceSession();
    const s: Session = { token: d.token, expiresAt: d.expiresAt, userId: 'device', name: null, kind: 'device' };
    await SecureStore.setItemAsync(K.session, JSON.stringify(s));
    setState((st) => ({ ...st, session: s }));
    return s;
  }, [state.session]);

  const signOut = useCallback(async () => {
    // One last save, but never keep anyone waiting for it.
    if (!live.current.backedUp) await Promise.race([backUp().catch(() => {}), new Promise((r) => setTimeout(r, 4000))]);
    await SecureStore.deleteItemAsync(K.session);
    googleSignOut();
    setState((st) => ({ ...st, session: null, backedUp: false }));
    // What the account bought goes with it, and comes back when signing in again.
    await forgetUser().catch(() => {});
    checkAccess().then((a) => a && setAccess(a), () => {});
  }, [backUp, setAccess]);

  const deleteAccount = useCallback(async () => {
    const { session } = live.current;
    if (!backsUp(session)) return;
    await eraseOnServer(session.token);
    await Promise.all([SecureStore.deleteItemAsync(K.session), AsyncStorage.removeItem(K.owner)]);
    googleSignOut();
    setState((st) => ({ ...st, session: null, backedUp: false }));
  }, []);

  const savePlan = useCallback(async (p: Plan) => {
    const next = savedAfter(p, live.current.plan);
    await AsyncStorage.setItem(K.plan, JSON.stringify(next));
    setState((st) => ({ ...st, plan: next, backedUp: false }));
  }, []);

  const logSession = useCallback(async (l: SessionLog) => {
    setState((st) => {
      const logs = [...st.logs, l];
      AsyncStorage.setItem(K.logs, JSON.stringify(logs));
      return { ...st, logs, backedUp: false };
    });
  }, []);

  const setPrefs = useCallback(async (p: Partial<Prefs>) => {
    if (p.appearance) applyAppearance(p.appearance);
    setState((st) => {
      const prefs = { ...st.prefs, ...p };
      AsyncStorage.setItem(K.prefs, JSON.stringify(prefs));
      return { ...st, prefs };
    });
  }, []);

  const resetAll = useCallback(async () => {
    live.current = { ...live.current, session: null }; // a save still on its way must not put the plan back
    await Promise.all([SecureStore.deleteItemAsync(K.session), AsyncStorage.multiRemove([K.plan, K.logs, K.access, K.prefs, K.owner])]);
    googleSignOut();
    await cancelReminders(true);
    applyAppearance(DEFAULT_PREFS.appearance);
    setState({ ready: true, prefs: DEFAULT_PREFS, session: null, plan: null, logs: [], access: { kind: 'none' }, backedUp: false });
    // A real purchase belongs to the Apple ID, not to this phone, so erasing the phone doesn't take it away.
    await forgetUser().catch(() => {});
    checkAccess().then((a) => a && setAccess(a), () => {});
  }, [setAccess]);

  const value = useMemo(
    () => ({ ...state, signIn, ensureSession, signOut, deleteAccount, savePlan, logSession, setAccess, setPrefs, resetAll }),
    [state, signIn, ensureSession, signOut, deleteAccount, savePlan, logSession, setAccess, setPrefs, resetAll],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore outside StoreProvider');
  return v;
}

export function sessionsToday(logs: SessionLog[], now = new Date()) {
  const t = todayKey(now);
  return logs.filter((l) => l.date === t).length;
}

/** The first session is free; the paywall comes before the second (design canvas P15). */
export function needsPaywall(s: Pick<State, 'access' | 'logs'>) {
  return currentAccess(s.access, testMode).kind === 'none' && s.logs.length >= 1;
}
