// App state: who is signed in, the saved plan, finished sessions and access (trial or paid).
// Everything is kept on the phone so sessions work offline.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { configure, hasAccess } from './purchases';
import type { Pace } from './pacing';
import { cancelReminders } from './reminders';
import { todayKey, type Plan } from './plan';

type Session = { token: string; userId: string; name: string | null; expiresAt: number };
type Access = { kind: 'none' } | { kind: 'trial' | 'monthly' | 'pass'; since: string; test: boolean };
export type SessionLog = { date: string; at: string; done: number; skipped: number; painBefore: number | null; painAfter: number | null };

export type Demonstrator = 'w' | 'm';
export type Prefs = {
  demonstrator: Demonstrator;
  whoDone: boolean;
  dayDone: boolean;
  times: string[];
  reminders: boolean;
  pace: Pace;
  voice: boolean;
};
const DEFAULT_PREFS: Prefs = { demonstrator: 'w', whoDone: false, dayDone: false, times: [], reminders: false, pace: 'normal', voice: true };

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
  signOut(): Promise<void>;
  savePlan(p: Plan): Promise<void>;
  logSession(l: SessionLog): Promise<void>;
  grant(kind: 'trial' | 'monthly' | 'pass', test: boolean): Promise<void>;
  setPrefs(p: Partial<Prefs>): Promise<void>;
  resetAll(): Promise<void>;
};

const Ctx = createContext<(State & Actions) | null>(null);
const K = { session: 'mendpace.session', plan: 'mendpace.plan', logs: 'mendpace.logs', access: 'mendpace.access', prefs: 'mendpace.prefs' };

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ ready: false, prefs: DEFAULT_PREFS, session: null, plan: null, logs: [], access: { kind: 'none' } });

  useEffect(() => {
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
      let access: Access = rawAccess ? JSON.parse(rawAccess) : { kind: 'none' };
      if (session) {
        configure(session.userId);
        // A real subscription in RevenueCat wins over what's saved on the phone (e.g. a refund or a lapse).
        const paid = await hasAccess().catch(() => null);
        if (paid === false && access.kind !== 'none' && !access.test) access = { kind: 'none' };
      }
      setState({
        ready: true,
        prefs: { ...DEFAULT_PREFS, ...(rawPrefs ? JSON.parse(rawPrefs) : {}) },
        session,
        plan: rawPlan ? JSON.parse(rawPlan) : null,
        logs: rawLogs ? JSON.parse(rawLogs) : [],
        access,
      });
    })();
  }, []);

  const signIn = useCallback(async (s: Session) => {
    await SecureStore.setItemAsync(K.session, JSON.stringify(s));
    configure(s.userId);
    setState((st) => ({ ...st, session: s }));
  }, []);

  const signOut = useCallback(async () => {
    await SecureStore.deleteItemAsync(K.session);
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

  const grant = useCallback(async (kind: 'trial' | 'monthly' | 'pass', test: boolean) => {
    const access: Access = { kind, since: new Date().toISOString(), test };
    await AsyncStorage.setItem(K.access, JSON.stringify(access));
    setState((st) => ({ ...st, access }));
  }, []);

  const setPrefs = useCallback(async (p: Partial<Prefs>) => {
    setState((st) => {
      const prefs = { ...st.prefs, ...p };
      AsyncStorage.setItem(K.prefs, JSON.stringify(prefs));
      return { ...st, prefs };
    });
  }, []);

  const resetAll = useCallback(async () => {
    await Promise.all([SecureStore.deleteItemAsync(K.session), AsyncStorage.multiRemove([K.plan, K.logs, K.access, K.prefs])]);
    await cancelReminders();
    setState({ ready: true, prefs: DEFAULT_PREFS, session: null, plan: null, logs: [], access: { kind: 'none' } });
  }, []);

  const value = useMemo(
    () => ({ ...state, signIn, signOut, savePlan, logSession, grant, setPrefs, resetAll }),
    [state, signIn, signOut, savePlan, logSession, grant, setPrefs, resetAll],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore outside StoreProvider');
  return v;
}

export function sessionsToday(logs: SessionLog[]) {
  const t = todayKey();
  return logs.filter((l) => l.date === t).length;
}

/** The first session is free; the paywall comes before the second (design canvas P15). */
export function needsPaywall(s: Pick<State, 'access' | 'logs'>) {
  return s.access.kind === 'none' && s.logs.length >= 1;
}
