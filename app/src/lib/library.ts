// The 60-exercise demo library (clips/manifest.json in this repo, served by GitHub Pages for now).
// The manifest is cached on the phone so names and steps work offline; videos stream and are cached by the player.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

export const CLIP_BASE = process.env.EXPO_PUBLIC_CLIP_BASE ?? 'https://graphixkid-cloud.github.io/rehab-preview/clips/';

type ClipFile = { file: string };
export type LibraryExercise = {
  id: string;
  name: string;
  area: string;
  kind: 'loop' | 'still';
  position: string;
  setup: string;
  steps: string[];
  script: string;
  review: { status: 'pending' | 'approved' | 'changes' };
  media: Partial<Record<'w-sage' | 'w-night' | 'm-sage' | 'm-night', { video?: ClipFile; poster: ClipFile }>>;
};

const CACHE = 'mendpace.library';
let memo: Record<string, LibraryExercise> | null = null;
let loading: Promise<Record<string, LibraryExercise>> | null = null;

/** Keeps the list for as long as the app runs. With no internet and nothing saved it gives an empty list and keeps nothing, so the next call tries again. */
async function load(): Promise<Record<string, LibraryExercise>> {
  try {
    const res = await fetch(CLIP_BASE + 'manifest.json');
    if (!res.ok) throw new Error(String(res.status));
    const text = await res.text();
    memo = index(JSON.parse(text));
    AsyncStorage.setItem(CACHE, text).catch(() => {});
  } catch {
    const saved = await AsyncStorage.getItem(CACHE).catch(() => null);
    if (saved) memo = index(JSON.parse(saved));
  }
  return memo ?? {};
}

const index = (m: { exercises: LibraryExercise[] }) => Object.fromEntries(m.exercises.map((e) => [e.id, e]));

const RETRY = 4000;

export function useLibrary() {
  const [lib, setLib] = useState<Record<string, LibraryExercise> | null>(memo);
  useEffect(() => {
    let on = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const go = async () => {
      if (!memo) {
        loading ??= load().finally(() => (loading = null));
        await loading.catch(() => {});
      }
      if (!on) return;
      setLib(memo ?? {});
      // Opened offline on a new phone: keep trying, or every exercise would say it has no film until the app restarts.
      if (!memo) timer = setTimeout(go, RETRY);
    };
    go();
    return () => {
      on = false;
      clearTimeout(timer);
    };
  }, []);
  return lib;
}

// The side each demo was filmed on: the person's own left or right, checked frame by frame. When the plan names the other side,
// the picture is mirrored. A demo that isn't here is never mirrored: it uses both sides, or doesn't show one side clearly.
// Check this list again whenever a clip is replaced.
type Filmed = 'left' | 'right';
const FILMED: Record<string, Filmed | { w: Filmed; m: Filmed }> = {
  'p-quad': 'right',
  'p-heel': 'right',
  'p-slr': { w: 'right', m: 'left' },
  'p-saq': 'right',
  'p-bend': 'right',
  laq: 'right',
  tke: 'right',
  hcurl: 'left',
  prone: 'right',
  hams: 'right',
  step: { w: 'left', m: 'right' },
  kstretch: 'right',
  abd: 'left',
  clam: 'left',
  habd: 'right',
  slabd: 'right',
  hext: 'left',
  hflex: 'left',
  quad: 'right',
  ankle: 'right',
  calf: 'right',
  sls: 'right',
  pend: 'left',
  slide: 'right',
  wwalk: 'right',
  bir: 'left',
  towel: 'right',
  elbow: 'right',
  isoflex: 'right',
  isoabd: 'left',
  iso: 'right',
  cer: 'right',
  sler: 'right',
  grip: 'right',
};

// The stills these clips replaced showed the other arm, and a phone can still have the old list saved.
const STILL: Record<string, Filmed> = { cer: 'left', sler: 'left' };

export function demoFor(ex: LibraryExercise | undefined, dark: boolean, who: 'w' | 'm' = 'w', side?: string | null) {
  if (!ex) return null;
  const light = dark ? 'night' : 'sage';
  const key = ([`${who}-${light}`, `w-${light}`, 'w-sage'] as const).find((k) => ex.media[k]);
  const m = key && ex.media[key];
  if (!m) return null;
  const filmed = (!m.video && STILL[ex.id]) || FILMED[ex.id];
  const shows = typeof filmed === 'object' ? filmed[key[0] as 'w' | 'm'] : filmed;
  const mirrored = !!shows && (side === 'left' || side === 'right') && side !== shows;
  return { video: m.video ? CLIP_BASE + m.video.file : null, poster: CLIP_BASE + m.poster.file, mirrored };
}
