// Icons by their iPhone name (SF Symbols). Android has no SF Symbols, so there each one is drawn as its Material twin.
// Use SymbolView from here, not from expo-symbols. A new icon needs a line in ANDROID: TypeScript checks it.
import { SymbolView as ExpoSymbolView, type AndroidSymbol, type SymbolViewProps } from 'expo-symbols';

const ANDROID = {
  'arrow.counterclockwise': 'replay',
  camera: 'photo_camera',
  checklist: 'checklist',
  checkmark: 'check',
  'checkmark.circle': 'check_circle',
  'checkmark.circle.fill': 'check_circle',
  'exclamationmark.circle': 'error',
  'checkmark.seal.fill': 'verified',
  'chevron.left': 'chevron_left',
  'doc.text': 'description',
  eye: 'visibility',
  'lock.fill': 'lock',
  'pause.circle': 'pause_circle',
  'pause.fill': 'pause',
  'play.fill': 'play_arrow',
  'rectangle.portrait': 'crop_portrait',
  sofa: 'weekend',
  'sparkle.magnifyingglass': 'search_insights',
  'speaker.slash.fill': 'volume_off',
  'speaker.wave.2': 'volume_up',
  'speaker.wave.2.fill': 'volume_up',
  'sun.max': 'light_mode',
  timer: 'timer',
  viewfinder: 'center_focus_weak',
  xmark: 'close',
} as const satisfies Record<string, AndroidSymbol>;

export type SFSymbol = keyof typeof ANDROID;

export function SymbolView({ name, ...rest }: Omit<SymbolViewProps, 'name'> & { name: SFSymbol }) {
  return <ExpoSymbolView name={{ ios: name, android: ANDROID[name], web: ANDROID[name] }} {...rest} />;
}
