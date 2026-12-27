/**
 * MendPace exercise demo library for the Expo app (expo-file-system, SDK 58 API).
 *
 * Same contract as the test build (clips/manifest.json, see clips/README.md):
 * - Core set (manifest `core: true`): shipped in the app binary; see coreAssets.ts.
 * - The patient's plan: downloaded once into the document directory (iOS can clear the cache directory) and kept.
 * - Anything else streams from CLIP_BASE, and can be saved on request.
 * - File names carry a content hash, so a fixed clip is a new name: download it, then prune names no exercise uses.
 * Requests carry no patient or account data.
 *
 * Every clip is pending review by a licensed PT until `review.status === 'approved'`; show that in the UI.
 * Not yet run on a device: treat as a starting point and test on a real iPhone and Android phone.
 */
import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';
import { CORE_ASSETS } from './coreAssets';

/** Today GitHub Pages; at launch the R2 bucket on our own domain, e.g. https://media.mendpace.com/clips/ */
export const CLIP_BASE = 'https://graphixkid-cloud.github.io/rehab-preview/clips/';

export type Demonstrator = 'w' | 'm';
export type Tone = 'sage' | 'night';
export type ClipFile = { file: string; bytes: number; sha256: string };
export type ClipMedia = { video?: ClipFile; poster: ClipFile };
export type Exercise = {
  id: string; name: string; area: string; kind: 'loop' | 'still';
  position: string; setup: string; steps: string[]; dose: string; script: string;
  aliases: string[]; aliasesReviewed: boolean; core: boolean; prototypeId: string | null;
  review: { status: 'pending' | 'approved' | 'changes'; by: string | null; date: string | null; note: string };
  media: Partial<Record<`${Demonstrator}-${Tone}`, ClipMedia>>;
};
export type Manifest = { version: number; bytes: number; exercises: Exercise[] };

const root = new Directory(Paths.document, 'clips');
const media = new Directory(root, 'media');
const manifestFile = new File(root, 'manifest.json');

function ensureDirs() {
  root.create({ idempotent: true, intermediates: true });
  media.create({ idempotent: true, intermediates: true });
}

/** Latest manifest from the network, falling back to the last saved copy, so the app works offline. */
export async function loadManifest(): Promise<Manifest> {
  ensureDirs();
  try {
    const res = await fetch(CLIP_BASE + 'manifest.json', { cache: 'no-store' });
    if (!res.ok) throw new Error('manifest ' + res.status);
    const text = await res.text();
    const m = JSON.parse(text) as Manifest;
    manifestFile.write(text);
    return m;
  } catch (e) {
    if (manifestFile.exists) return JSON.parse(await manifestFile.text()) as Manifest;
    throw e;
  }
}

/** Every file one exercise needs for one demonstrator: both grades, so the app can follow light and dark mode. */
export function filesFor(ex: Exercise, g: Demonstrator): ClipFile[] {
  return (['sage', 'night'] as Tone[]).flatMap(t => {
    const x = ex.media[`${g}-${t}`];
    return x ? [x.video, x.poster].filter((f): f is ClipFile => !!f) : [];
  });
}

const local = (f: ClipFile) => new File(media, f.file.split('/').pop()!);

/**
 * Where to play a file from: the saved copy, the copy in the app binary, or the network.
 * Pass the result to expo-video / expo-image as the source uri.
 */
export async function uriFor(f: ClipFile): Promise<string> {
  const saved = local(f);
  if (saved.exists) return saved.uri;
  const bundled = CORE_ASSETS[f.file];
  if (bundled != null) {
    const a = Asset.fromModule(bundled);
    await a.downloadAsync();
    if (a.localUri) return a.localUri;
  }
  return CLIP_BASE + f.file;
}

export const isSaved = (ex: Exercise, g: Demonstrator) =>
  filesFor(ex, g).every(f => local(f).exists || CORE_ASSETS[f.file] != null);

/**
 * Download once and keep. Already saved or bundled files are skipped. A failed file is left out and reported,
 * and the session falls back to the network or the sheet drawing; it never waits on a download.
 */
export async function save(exs: Exercise[], g: Demonstrator, opts: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {}) {
  ensureDirs();
  const todo = exs.flatMap(ex => filesFor(ex, g)).filter(f => !local(f).exists && CORE_ASSETS[f.file] == null);
  const failed: string[] = [];
  let done = 0;
  for (const f of todo) {
    if (opts.signal?.aborted) break;
    const tmp = new File(media, local(f).name + '.part');
    try {
      if (tmp.exists) tmp.delete();
      await File.downloadFileAsync(CLIP_BASE + f.file, tmp, { idempotent: true, signal: opts.signal });
      if (tmp.size !== f.bytes) throw new Error(`size ${tmp.size} != ${f.bytes}`);
      tmp.move(local(f)); /* only complete files ever carry the real name */
    } catch (e) {
      failed.push(f.file);
      if (tmp.exists) tmp.delete();
    }
    opts.onProgress?.(++done, todo.length);
  }
  return { saved: todo.length - failed.length, failed };
}

/** The exercises on the patient's confirmed plan, by the library ids the sheet matcher returned. */
export const planExercises = (m: Manifest, ids: string[]) => m.exercises.filter(ex => ids.includes(ex.id));

/**
 * Call when the patient confirms their plan, and when the manifest changes: saves the plan's clips first,
 * then removes saved files that neither the plan nor anything the patient chose to keep still uses.
 */
export async function syncPlan(m: Manifest, planIds: string[], g: Demonstrator, keepIds: string[] = []) {
  const plan = planExercises(m, planIds);
  const result = await save(plan, g);
  const keep = new Set(
    m.exercises.filter(ex => planIds.includes(ex.id) || keepIds.includes(ex.id))
      .flatMap(ex => (['w', 'm'] as Demonstrator[]).flatMap(d => filesFor(ex, d)))
      .map(f => f.file.split('/').pop()!)
  );
  for (const item of media.list()) if (item instanceof File && !keep.has(item.name)) item.delete();
  return result;
}

/** Simple sheet-name matcher: exact name or alias, ignoring case and punctuation. Unmatched names go to the unmatched-exercise log. */
export function match(m: Manifest, sheetName: string): Exercise | null {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const n = norm(sheetName);
  return m.exercises.find(ex => [ex.name, ...ex.aliases].some(a => norm(a) === n)) ?? null;
}
