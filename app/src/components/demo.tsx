// A silent demo of one exercise from the library, or its still picture. In a session it moves, holds and returns with the count.
import { useEventListener } from 'expo';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { StyleSheet, useColorScheme, View } from 'react-native';

import { demoFor, type LibraryExercise } from '@/lib/library';
import { useStore } from '@/lib/store';
import { SymbolView } from './symbol';
import { Badge } from './ui';
import { radius, useLayout, usePalette } from '@/theme';

// Store builds (EXPO_PUBLIC_STORE_BUILD=1) show only PT-approved demos (Rick, 21 Dec). Test builds show every demo with a label.
const STORE_BUILD = process.env.EXPO_PUBLIC_STORE_BUILD === '1';

/** What the demo should be doing now. A new key starts it, `elapsed` seconds in. */
export type Cue = {
  key: string;
  // squeeze: a hold with no separate move before it, so the demo gets there quickly and then stays.
  kind: 'move' | 'squeeze' | 'hold' | 'back' | 'still' | 'loop';
  seconds: number;
  elapsed: number;
  paused: boolean;
  rep: number;
  side: 1 | 2 | null;
};

// Which seconds of a clip show the move and the way back: from rest to the working position in the middle, then back.
type Film = { move: [number, number]; back: [number, number] };
// These clips show two reps: one with each leg (or to each side), or the same ankle circle twice.
const PAIRS = new Set(['smarch', 'march', 'ltr', 'ankle']);
function filmOf(id: string, duration: number, rep: number, side: 1 | 2 | null): Film {
  // Two lifts in one clip: out with the first, back with the second.
  if (id === 'hext') return { move: [0, 1.4], back: [2.95, duration - 0.1] };
  // This one stays at the top for over a second: up to where that starts, back from where it ends.
  if (id === 'ptilt') return { move: [0, 1.8], back: [3.15, duration - 0.1] };
  const length = PAIRS.has(id) ? duration / 2 : duration;
  // One side at a time: that side's half for every rep. Otherwise the reps take turns.
  const second = PAIRS.has(id) && (side ? side === 2 : rep > 0 && rep % 2 === 0);
  const start = second ? length : 0;
  const mid = start + length / 2;
  // Just short of the last frame: the player's own stop at the end can arrive late and freeze the next rep.
  return { move: [start, mid], back: [mid, start + length - 0.1] };
}
// Clips with no single out-and-back: they loop, and a hold stops on this second.
const LOOPS: Record<string, number> = { tandem: 0, bike: 0, pend: 0 };
const SQUEEZE = 1.2;
// Each move ends this long before the count does: time to stop and get to the start of the next one.
const SPARE = 0.3;
// How long a jump gets to land before the clip plays, in ms.
const LAND = 150;

// The second to stop at, where the next part starts, and what sets it going at the right speed.
type Stop = { at: number; next: number; play: () => void };

/**
 * Points the player at the part of the clip for this cue. Returns the part to play, or null to leave it playing or still.
 * It never jumps and plays at once: on an iPhone that can leave the picture frozen while the clip runs on, until the next jump.
 * So the jump is made at the end of the part before, while the picture is still. When it can't be, `landing` says to wait before playing.
 */
function aim(p: VideoPlayer, id: string, cue: Cue): (Stop & { landing: boolean }) | null {
  const loops = id in LOOPS;
  const holding = cue.kind === 'hold' || cue.kind === 'squeeze';
  p.loop = cue.kind === 'loop' || loops;
  if (cue.kind === 'loop' || (loops && !holding)) {
    if (!cue.paused) p.play();
    return null;
  }
  const film = filmOf(id, p.duration, cue.rep, cue.side);
  if (cue.kind === 'hold' || cue.kind === 'still' || loops) {
    p.pause();
    // Held where the way back starts: the same position, and the move before has already gone there.
    const at = loops ? LOOPS[id] : holding ? film.back[0] : film.move[0];
    if (Math.abs(p.currentTime - at) > 0.1) p.currentTime = at;
    return null;
  }
  const [from, to] = cue.kind === 'back' ? film.back : film.move;
  const seconds = cue.kind === 'squeeze' ? Math.min(SQUEEZE, cue.seconds / 2) : cue.seconds - SPARE;
  const part = Math.min(1, cue.elapsed / seconds);
  const at = from + (to - from) * part;
  const jump = Math.abs(p.currentTime - at) > 0.05;
  const play = () => {
    p.playbackRate = (to - from) / seconds;
    p.play();
  };
  if (jump || part === 1 || cue.paused) p.pause();
  if (jump) p.currentTime = at;
  if (part === 1) return null;
  return { at: to, next: cue.kind === 'back' ? filmOf(id, p.duration, cue.rep + 1, cue.side).move[0] : film.back[0], play, landing: jump };
}

/** The end of a part: stop, and while the picture is still, go to where the next one starts. */
function settle(p: VideoPlayer, stop: Stop) {
  p.pause();
  if (Math.abs(stop.next - stop.at) > 0.05) p.currentTime = stop.next;
}

function useCue(player: VideoPlayer, id: string, cue: Cue) {
  const stop = useRef<Stop | null>(null);
  const landing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [loaded, setLoaded] = useState<VideoPlayer | null>(null);
  const ready = loaded === player;
  // A step that began while the clip was loading: it starts, part way in, as soon as the clip is ready.
  const missed = useRef(false);
  const [retry, setRetry] = useState(0);
  // Plays the current part, unless a jump is still landing: then its timer does.
  const go = () => {
    if (landing.current == null && !cue.paused) stop.current?.play();
  };
  const land = useEffectEvent(() => {
    landing.current = undefined;
    go();
  });
  const start = useEffectEvent(() => {
    clearTimeout(landing.current);
    landing.current = undefined;
    missed.current = player.status !== 'readyToPlay';
    if (missed.current) return;
    const part = aim(player, id, cue);
    stop.current = part;
    if (part?.landing) landing.current = setTimeout(() => land(), LAND);
    else go();
  });
  useEffect(() => () => clearTimeout(landing.current), [player]);
  useEventListener(player, 'statusChange', ({ status }) => {
    if (status !== 'readyToPlay') return;
    setLoaded(player);
    if (missed.current) setRetry((n) => n + 1);
  });
  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    // Well past the stop is a late report from before the jump back to the start: stopping on it would freeze the next rep.
    const s = stop.current;
    if (!s || currentTime < s.at - 0.03 || currentTime > s.at + 0.5) return;
    stop.current = null;
    settle(player, s);
  });
  // Something else stopped it mid-move (an interruption, a slow connection): carry on.
  useEventListener(player, 'playingChange', ({ isPlaying }) => {
    if (!isPlaying) go();
  });
  // After the listeners: a clip that loaded before they were attached is caught here.
  useEffect(() => start(), [player, id, cue.key, ready, retry]);
  const resume = useEffectEvent(() => {
    if (cue.paused) player.pause();
    else if (stop.current) go();
    else if (cue.kind === 'loop' || (id in LOOPS && cue.kind !== 'hold' && cue.kind !== 'squeeze')) player.play();
  });
  useEffect(() => resume(), [player, cue.paused]);
}

// Before the exercise starts, the demo runs by itself. If the sheet asks for a hold, it stops there for a moment.
const PREVIEW = [
  { kind: 'move', seconds: 3 },
  { kind: 'hold', seconds: 2.5 },
  { kind: 'back', seconds: 3 },
  { kind: 'still', seconds: 1 },
] as const;

function usePreview(on: boolean): Cue {
  const [n, setN] = useState(0);
  const step = PREVIEW[n % PREVIEW.length];
  useEffect(() => {
    if (!on) return;
    const id = setTimeout(() => setN((v) => v + 1), step.seconds * 1000);
    return () => clearTimeout(id);
  }, [on, n, step.seconds]);
  const base = { elapsed: 0, paused: false, rep: Math.floor(n / PREVIEW.length) + 1, side: null };
  return on ? { key: `p${n}`, ...step, ...base } : { key: 'loop', kind: 'loop', seconds: 0, ...base };
}

type DemoProps = { exercise: LibraryExercise | undefined; side?: string | null; height?: number; cue?: Cue; holds?: boolean };

/** `side` is the plan's: the demo is mirrored when it was filmed on the other one. */
export function Demo({ exercise, side, height: asked, cue, holds = false }: DemoProps) {
  const { wide } = useLayout();
  const height = asked ?? (wide ? 510 : 240);
  // Demos are 4:3, and the box keeps that shape so nobody's head or feet are cropped.
  const size = { aspectRatio: 4 / 3, maxWidth: (height * 4) / 3, maxHeight: height, alignSelf: 'center' as const };
  const dark = useColorScheme() === 'dark';
  const c = usePalette();
  const who = useStore().prefs.demonstrator;
  const src = STORE_BUILD && exercise?.review.status !== 'approved' ? undefined : demoFor(exercise, dark, who, side);
  const player = useVideoPlayer(src?.video ? { uri: src.video, useCaching: true } : null, (p) => {
    p.muted = true;
    p.timeUpdateEventInterval = 0.05;
  });
  const id = exercise?.id ?? '';
  const preview = usePreview(!cue && holds && !(id in LOOPS));
  useCue(player, id, cue ?? preview);
  // Just the label: an empty box the size of a demo would push the sheet's own instructions off the screen.
  if (!src) return <Badge label="No demo yet" kind="warn" />;
  const unchecked = exercise?.review.status !== 'approved';
  return (
    <View style={{ gap: 6 }}>
      <View accessible accessibilityRole="image" accessibilityLabel={`Demo: ${exercise?.name}`} style={[styles.box, size, { backgroundColor: c.surfaceAlt }]}>
        {src.video ? (
          <View style={[StyleSheet.absoluteFill, src.mirrored && styles.mirrored]}>
            {/* Shows until the first video frame is ready, so the demo doesn't blink off between screens. */}
            <Image source={src.poster} style={StyleSheet.absoluteFill} contentFit="cover" />
            {/* textureView: Android's default surface ignores the box's rounded corners. */}
            <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} surfaceType="textureView" />
          </View>
        ) : (
          <Image source={src.poster} style={[StyleSheet.absoluteFill, src.mirrored && styles.mirrored]} contentFit="cover" />
        )}
      </View>
      {/* Under the picture: on top of it, the label hid the feet. */}
      {unchecked ? <Badge label="Demo not yet checked by a PT" kind="warn" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  mirrored: { transform: [{ scaleX: -1 }] },
  box: { width: '100%', borderRadius: radius.md, overflow: 'hidden', borderCurve: 'continuous' },
  thumb: { borderRadius: radius.sm, overflow: 'hidden', borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
});

type ThumbProps = { exercise: LibraryExercise | undefined; side?: string | null; size?: number; who?: 'w' | 'm' };

/** Small still of an exercise for lists, in the picture's own 4:3 shape: a square cut heads and feet off. Exercises not in the library get a plain placeholder. */
export function Thumb({ exercise, side, size = 84, who }: ThumbProps) {
  const dark = useColorScheme() === 'dark';
  const c = usePalette();
  const mine = useStore().prefs.demonstrator;
  const src = demoFor(exercise, dark, who ?? mine, side);
  return (
    <View style={[styles.thumb, { width: size, height: size * 0.75, backgroundColor: c.surfaceAlt }]}>
      {src ? (
        <Image source={src.poster} style={[StyleSheet.absoluteFill, src.mirrored && styles.mirrored]} contentFit="cover" transition={150} />
      ) : (
        <SymbolView name="doc.text" size={size * 0.3} tintColor={c.text2} />
      )}
    </View>
  );
}
