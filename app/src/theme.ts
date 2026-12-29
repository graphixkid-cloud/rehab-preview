// MendPace "Sage" palette, the same values as the test build (index.html .t-sage).
import { Appearance, Dimensions, Platform, useColorScheme, useWindowDimensions } from 'react-native';

import { setNightMode } from '@/lib/awake';

const light = {
  canvas: '#F5F3EE',
  surface: '#FFFFFF',
  surfaceAlt: '#EBE8E0',
  border: '#DCD7CC',
  text: '#20261F',
  text2: '#535A51',
  accent: '#3C6351',
  accentPressed: '#2F5041',
  accentSubtle: '#DFE8DF',
  onAccent: '#FFFFFF',
  track: '#E3DED3',
  warn: '#8A5A00',
  warnBg: '#FBEFD5',
  bad: '#A23B2C',
  badBg: '#F8E1DC',
  ok: '#2E6B45',
  okBg: '#DDEEE1',
};

const dark: typeof light = {
  canvas: '#0E1215',
  surface: '#171C20',
  surfaceAlt: '#1F262B',
  border: '#2C353B',
  text: '#F2F5F6',
  text2: '#B5C0C7',
  accent: '#A9CDB9',
  accentPressed: '#A9CDB9',
  accentSubtle: '#1D3329',
  onAccent: '#0F2A1E',
  track: '#263038',
  warn: '#FFC861',
  warnBg: '#3A2600',
  bad: '#FF9E91',
  badBg: '#3D1611',
  ok: '#7BD9A2',
  okBg: '#12301F',
};

export type Palette = typeof light;

export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? dark : light;
}

/** Settings > Appearance. `system` follows the device. */
export type AppearanceChoice = 'system' | 'light' | 'dark';

/** Switches the whole app at once: useColorScheme, and native parts such as alerts, the tab bar and the keyboard. The device forgets it on restart, so the store applies the saved choice each time. */
export function applyAppearance(choice: AppearanceChoice) {
  Appearance.setColorScheme(choice === 'system' ? 'auto' : choice);
  setNightMode(choice);
}

export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 };
export const radius = { sm: 10, md: 16, lg: 24, pill: 999 };

/** Readable column width. On iPad, screens centre a column this wide instead of stretching edge to edge. */
export const COLUMN = 680;

/** What to call this device in the app's text. */
export const ANDROID = Platform.OS === 'android';
export const STORE = ANDROID ? 'Google' : 'Apple';
export const STORE_ACCOUNT = ANDROID ? 'Google account' : 'Apple ID';
/** Where a plan is cancelled: "until you cancel it in …". */
export const STORE_SUBSCRIPTIONS = ANDROID ? 'Google Play' : 'Apple’s settings';
const androidTablet = ANDROID && Math.min(Dimensions.get('screen').width, Dimensions.get('screen').height) >= 600;
export const DEVICE = Platform.OS === 'ios' && Platform.isPad ? 'iPad' : androidTablet ? 'tablet' : 'phone';
/** The device's own name, for "in your iPhone Settings". */
export const DEVICE_NAME = ANDROID ? DEVICE : DEVICE === 'iPad' ? 'iPad' : 'iPhone';

/**
 * Layout facts for responsive screens: tablet = iPad-sized window, split = wide enough for side-by-side panes,
 * wide = any window wider than a phone, including half of an iPad in Split View.
 */
export function useLayout() {
  const { width, height, fontScale } = useWindowDimensions();
  const tablet = Math.min(width, height) >= 600 && width >= 600;
  // An iPad window smaller than the screen: iPadOS draws its close and resize buttons over the top left corner.
  const screen = Dimensions.get('screen');
  const windowed = DEVICE === 'iPad' && width * height < screen.width * screen.height * 0.98;
  return { width, height, fontScale, tablet, wide: width >= 500, windowed, split: tablet && width >= 900 && width > height };
}
