// App state: who is signed in, the saved plan, finished sessions and access (trial or paid).
// Everything is kept on the phone so sessions work offline.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { currentAccess, stillBilling, type Access } from './access';
import { deviceSession } from './api';
import { googleSignOut } from './google';
import { checkAccess, forgetUser, identify, startPurchases, testMode } from './purchases';
import type { Pace } from './pacing';
import { cancelReminders, cancelTrialReminder, restoreReminders } from './reminders';
import { todayKey, type Plan } from './plan';
import { applyAppearance, type AppearanceChoice } from '@/theme';

export type Session = { token: string; userId: string; name: string | null; expiresAt: number; kind: 'device' | 'apple' | 'google' | 'dev' };

/** A real account, the kind purchases are tied to. Not the no-account token of a phone, and not the test account. */
export const hasAccount = (s: Session | null) => s?.kind === 'apple' || s?.kind === 'google';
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
};

type Actions = {
  signIn(s: Session): Promise<void>;
  /** The current token, making a no-account one for this phone if needed. */
  ensureSession(): Promise<Session>;
  signOut(): Promise<void>;
  savePlan(p: Plan): Promise<void>;
  logSession(l: SessionLog): Promise<void>;
  setAccess(a: Access): Promise<void>;
  setPrefs(p: Partial<Prefs>): Promise<void>;
  resetAll(): Promise<void>;
};

const Ctx = createContext<(State & Actions) | null>(null);
const K = { session: 'mendpace.session', plan: 'mendpace.plan', logs: 'mendpace.logs', access: 'mendpace.access', prefs: 'mendpace.prefs' };

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ ready: false, prefs: DEFAULT_PREFS, session: null, plan: null, logs: [], access: { kind: 'none' } });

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
      });
      // After the saved access is in place: what Apple and RevenueCat say wins over it (a renewal, a refund, a lapse).
      startPurchases(setAccess);
      if (session && hasAccount(session)) identify(session.userId).then((a) => a && setAccess(a), () => {});
    })();
  }, [setAccess]);

  // Coming back to the app is when a renewal, or a purchase on another device, should show up.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && state.ready) checkAccess().then((a) => a && setAccess(a), () => {});
    });
    return () => sub.remove();
  }, [state.ready, setAccess]);

  const signIn = useCallback(async (s: Session) => {
    await SecureStore.setItemAsync(K.session, JSON.stringify(s));
    if (hasAccount(s)) identify(s.userId).then((a) => a && setAccess(a), () => {});
    setState((st) => ({ ...st, session: s }));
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
    await SecureStore.deleteItemAsync(K.session);
    googleSignOut();
    setState((st) => ({ ...st, session: null }));
  }, []);

  const savePlan = useCallback(async (p: Plan) => {
    await AsyncStorage.setItem(K.plan, JSON.stringify(p));
    setState((st) => ({ ...st, plan: p }));
  }, []);

  const logSession = useCallback(async (l: SessionLog) => {
    setState((st) => {
      const logs = [...st.logs, l];
      AsyncStorage.setItem(K.logs, JSON.stringify(logs));
      return { ...st, logs };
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
    await Promise.all([SecureStore.deleteItemAsync(K.session), AsyncStorage.multiRemove([K.plan, K.logs, K.access, K.prefs])]);
    googleSignOut();
    await cancelReminders(true);
    applyAppearance(DEFAULT_PREFS.appearance);
    setState({ ready: true, prefs: DEFAULT_PREFS, session: null, plan: null, logs: [], access: { kind: 'none' } });
    // A real purchase belongs to the Apple ID, not to this phone, so erasing the phone doesn't take it away.
    await forgetUser().catch(() => {});
    checkAccess().then((a) => a && setAccess(a), () => {});
  }, [setAccess]);

  const value = useMemo(
    () => ({ ...state, signIn, ensureSession, signOut, savePlan, logSession, setAccess, setPrefs, resetAll }),
    [state, signIn, ensureSession, signOut, savePlan, logSession, setAccess, setPrefs, resetAll],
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
