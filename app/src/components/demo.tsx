// A looping, silent demo of one exercise from the library, or its still picture.
import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { useVideoPlayer, VideoView } from 'expo-video';
import { StyleSheet, useColorScheme, View } from 'react-native';

import { demoFor, type LibraryExercise } from '@/lib/library';
import { useStore } from '@/lib/store';
import { Badge } from './ui';
import { radius, useLayout, usePalette } from '@/theme';

// Store builds (EXPO_PUBLIC_STORE_BUILD=1) show only PT-approved demos (Rick, 21 Dec). Test builds show every demo with a label.
const STORE_BUILD = process.env.EXPO_PUBLIC_STORE_BUILD === '1';

export function Demo({ exercise, height: asked }: { exercise: LibraryExercise | undefined; height?: number }) {
  const { wide } = useLayout();
  const height = asked ?? (wide ? 510 : 240);
  // Demos are 4:3. Wider than a phone, the box keeps that shape so nobody's head or feet are cropped.
  const size = wide ? { aspectRatio: 4 / 3, maxWidth: (height * 4) / 3, maxHeight: height, alignSelf: 'center' as const } : { height };
  const dark = useColorScheme() === 'dark';
  const c = usePalette();
  const who = useStore().prefs.demonstrator;
  const src = STORE_BUILD && exercise?.review.status !== 'approved' ? undefined : demoFor(exercise, dark, who);
  const player = useVideoPlayer(src?.video ? { uri: src.video, useCaching: true } : null, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  // Just the label: an empty box the size of a demo would push the sheet's own instructions off the screen.
  if (!src) return <Badge label="No demo yet" kind="warn" />;
  // Short demos (large text) show the whole frame, with the review label under the picture instead of over it.
  const small = height < 220;
  const fit = small ? 'contain' : 'cover';
  const unchecked = exercise?.review.status !== 'approved';
  return (
    <View style={{ gap: 6 }}>
      <View style={[styles.box, size, { backgroundColor: c.surfaceAlt }]}>
        {src.video ? (
          <>
            {/* Shows until the first video frame is ready, so the demo doesn't blink off between screens. */}
            <Image source={src.poster} style={StyleSheet.absoluteFill} contentFit={fit} />
            <VideoView player={player} style={StyleSheet.absoluteFill} contentFit={fit} nativeControls={false} />
          </>
        ) : (
          <Image source={src.poster} style={StyleSheet.absoluteFill} contentFit={fit} />
        )}
        {unchecked && !small ? (
          <View style={styles.tag}>
            <Badge label="Demo not yet checked by a PT" kind="warn" />
          </View>
        ) : null}
      </View>
      {unchecked && small ? <Badge label="Demo not yet checked by a PT" kind="warn" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: '100%', borderRadius: radius.md, overflow: 'hidden', borderCurve: 'continuous' },
  tag: { position: 'absolute', left: 8, bottom: 8 },
  thumb: { borderRadius: radius.sm, overflow: 'hidden', borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
});

/** Small still of an exercise for lists. Exercises not in the library get a plain placeholder. */
export function Thumb({ exercise, size = 64, who }: { exercise: LibraryExercise | undefined; size?: number; who?: 'w' | 'm' }) {
  const dark = useColorScheme() === 'dark';
  const c = usePalette();
  const mine = useStore().prefs.demonstrator;
  const src = demoFor(exercise, dark, who ?? mine);
  return (
    <View style={[styles.thumb, { width: size, height: size, backgroundColor: c.surfaceAlt }]}>
      {src ? (
        <Image source={src.poster} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
      ) : (
        <SymbolView name="doc.text" size={size * 0.4} tintColor={c.text2} />
      )}
    </View>
  );
}
