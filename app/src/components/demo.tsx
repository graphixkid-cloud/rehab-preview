// A silent demo of one exercise from the library, or its still picture. In a session it moves, holds and returns with the count.
import { useEventListener } from 'expo';
import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { StyleSheet, useColorScheme, View } from 'react-native';

import { demoFor, type LibraryExercise } from '@/lib/library';
import { useStore } from '@/lib/store';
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
};

// Which seconds of a clip show the move and the way back. Most run from rest to the working position in the middle, then back.
type Film = { move: [number, number]; back: [number, number] };
function filmOf(id: string, duration: number): Film {
  // Two squats in one clip: down with the second, up with the first, which joins up at both ends.
  if (id === 'squat') return { move: [3, 4.7], back: [1.3, 3] };
  // Two lifts in one clip: out with the first, back with the second.
  if (id === 'hext') return { move: [0, 1.4], back: [2.95, duration - 0.1] };
  const mid = id === 'abd' || id === 'er' ? 1.6 : duration / 2;
  // Just short of the last frame: the player's own stop at the end can arrive late and freeze the next rep.
  return { move: [0, mid], back: [mid, duration - 0.1] };
}
// Clips with no single out-and-back: they loop, and a hold stops on this second.
const LOOPS: Record<string, number> = { tandem: 0, shift: 0, ltr: 0, smarch: 0, march: 0, bike: 0, pend: 0 };
const SQUEEZE = 1.2;

/** Points the player at the part of the clip for this cue. Returns the second to stop at, or null to leave it playing or still. */
function aim(p: VideoPlayer, id: string, cue: Cue): number | null {
  const loops = id in LOOPS;
  const holding = cue.kind === 'hold' || cue.kind === 'squeeze';
  p.loop = cue.kind === 'loop' || loops;
  if (cue.kind === 'loop' || (loops && !holding)) {
    if (!cue.paused) p.play();
    return null;
  }
  const film = filmOf(id, p.duration);
  if (cue.kind === 'hold' || cue.kind === 'still' || loops) {
    p.pause();
    const at = loops ? LOOPS[id] : film.move[holding ? 1 : 0];
    // Already there after the move: another jump would only flicker.
    if (Math.abs(p.currentTime - at) > 0.1) p.currentTime = at;
    return null;
  }
  const [from, to] = cue.kind === 'back' ? film.back : film.move;
  const seconds = cue.kind === 'squeeze' ? Math.min(SQUEEZE, cue.seconds / 2) : cue.seconds * 0.95;
  const part = Math.min(1, cue.elapsed / seconds);
  const at = from + (to - from) * part;
  // Jumping to where it already is, just as it starts, can leave the picture frozen while the clip runs on.
  if (Math.abs(p.currentTime - at) > 0.05) p.currentTime = at;
  p.playbackRate = (to - from) / seconds;
  if (part === 1) {
    p.pause();
    return null;
  }
  if (cue.paused) p.pause();
  else p.play();
  return to;
}

function useCue(player: VideoPlayer, id: string, cue: Cue) {
  const stopAt = useRef<number | null>(null);
  const [loaded, setLoaded] = useState<VideoPlayer | null>(null);
  const ready = loaded === player;
  const start = useEffectEvent(() => {
    if (player.status === 'readyToPlay') stopAt.current = aim(player, id, cue);
  });
  useEventListener(player, 'statusChange', ({ status }) => {
    if (status === 'readyToPlay') setLoaded(player);
  });
  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    // Well past the stop is a late report from before the jump back to the start: stopping on it would freeze the next rep.
    if (stopAt.current == null || currentTime < stopAt.current - 0.03 || currentTime > stopAt.current + 0.5) return;
    stopAt.current = null;
    player.pause();
  });
  // Something else stopped it mid-move (an interruption, a slow connection): carry on.
  useEventListener(player, 'playingChange', ({ isPlaying }) => {
    if (!isPlaying && stopAt.current != null && !cue.paused) player.play();
  });
  // After the listeners: a clip that loaded before they were attached is caught here.
  useEffect(() => start(), [player, id, cue.key, ready]);
  const resume = useEffectEvent(() => {
    if (cue.paused) player.pause();
    else if (stopAt.current != null || cue.kind === 'loop' || (id in LOOPS && cue.kind !== 'hold' && cue.kind !== 'squeeze')) player.play();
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
  return on ? { key: `p${n}`, ...step, elapsed: 0, paused: false } : { key: 'loop', kind: 'loop', seconds: 0, elapsed: 0, paused: false };
}

export function Demo({ exercise, height: asked, cue, holds = false }: { exercise: LibraryExercise | undefined; height?: number; cue?: Cue; holds?: boolean }) {
  const { wide } = useLayout();
  const height = asked ?? (wide ? 510 : 240);
  // Demos are 4:3, and the box keeps that shape so nobody's head or feet are cropped.
  const size = { aspectRatio: 4 / 3, maxWidth: (height * 4) / 3, maxHeight: height, alignSelf: 'center' as const };
  const dark = useColorScheme() === 'dark';
  const c = usePalette();
  const who = useStore().prefs.demonstrator;
  const src = STORE_BUILD && exercise?.review.status !== 'approved' ? undefined : demoFor(exercise, dark, who);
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
      <View style={[styles.box, size, { backgroundColor: c.surfaceAlt }]}>
        {src.video ? (
          <>
            {/* Shows until the first video frame is ready, so the demo doesn't blink off between screens. */}
            <Image source={src.poster} style={StyleSheet.absoluteFill} contentFit="cover" />
            <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} />
          </>
        ) : (
          <Image source={src.poster} style={StyleSheet.absoluteFill} contentFit="cover" />
        )}
      </View>
      {/* Under the picture: on top of it, the label hid the feet. */}
      {unchecked ? <Badge label="Demo not yet checked by a PT" kind="warn" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: '100%', borderRadius: radius.md, overflow: 'hidden', borderCurve: 'continuous' },
  thumb: { borderRadius: radius.sm, overflow: 'hidden', borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
});

/** Small still of an exercise for lists, in the picture's own 4:3 shape: a square cut heads and feet off. Exercises not in the library get a plain placeholder. */
export function Thumb({ exercise, size = 84, who }: { exercise: LibraryExercise | undefined; size?: number; who?: 'w' | 'm' }) {
  const dark = useColorScheme() === 'dark';
  const c = usePalette();
  const mine = useStore().prefs.demonstrator;
  const src = demoFor(exercise, dark, who ?? mine);
  return (
    <View style={[styles.thumb, { width: size, height: size * 0.75, backgroundColor: c.surfaceAlt }]}>
      {src ? (
        <Image source={src.poster} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
      ) : (
        <SymbolView name="doc.text" size={size * 0.3} tintColor={c.text2} />
      )}
    </View>
  );
}
