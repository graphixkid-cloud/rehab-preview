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

async function load(): Promise<Record<string, LibraryExercise>> {
  if (memo) return memo;
  try {
    const res = await fetch(CLIP_BASE + 'manifest.json');
    if (!res.ok) throw new Error(String(res.status));
    const text = await res.text();
    await AsyncStorage.setItem(CACHE, text);
    memo = index(JSON.parse(text));
  } catch {
    const saved = await AsyncStorage.getItem(CACHE);
    memo = saved ? index(JSON.parse(saved)) : {};
  }
  return memo;
}

const index = (m: { exercises: LibraryExercise[] }) => Object.fromEntries(m.exercises.map((e) => [e.id, e]));

export function useLibrary() {
  const [lib, setLib] = useState<Record<string, LibraryExercise> | null>(memo);
  useEffect(() => {
    if (!lib) load().then(setLib);
  }, [lib]);
  return lib;
}

export function demoFor(ex: LibraryExercise | undefined, dark: boolean, who: 'w' | 'm' = 'w') {
  if (!ex) return null;
  const m = ex.media[`${who}-${dark ? 'night' : 'sage'}`] ?? ex.media[`w-${dark ? 'night' : 'sage'}`] ?? ex.media['w-sage'];
  if (!m) return null;
  return { video: m.video ? CLIP_BASE + m.video.file : null, poster: CLIP_BASE + m.poster.file };
}
