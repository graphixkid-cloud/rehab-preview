// MendPace "Sage" palette, the same values as the test build (index.html .t-sage).
import { useColorScheme } from 'react-native';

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

export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 };
export const radius = { sm: 10, md: 16, lg: 24, pill: 999 };
