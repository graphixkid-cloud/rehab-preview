// Android has no SF Symbols: each icon is a letter of the Material Symbols font. Drawn here and not by expo-symbols, because
// that lets the icon grow with the phone's font size while its box doesn't, and at large sizes the icons were cut off.
import { useFonts } from 'expo-font';
import regular from 'expo-symbols/androidWeights/regular';
import { Text, View } from 'react-native';

import type { IconProps } from './symbol';
import { MATERIAL, type SFSymbol } from './symbol-names';

export type { SFSymbol };

export function SymbolView({ name, size = 24, tintColor, style, accessibilityLabel }: IconProps) {
  const [loaded] = useFonts({ [regular.name]: regular.font });
  return (
    <View collapsable={false} accessibilityLabel={accessibilityLabel} style={[{ width: size, height: size }, style]}>
      {loaded ? (
        <Text aria-hidden allowFontScaling={false} style={{ fontFamily: regular.name, color: tintColor, fontSize: size, lineHeight: size }}>
          {String.fromCodePoint(MATERIAL[name])}
        </Text>
      ) : null}
    </View>
  );
}
