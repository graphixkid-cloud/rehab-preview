// Icons by their iPhone name (SF Symbols). Use SymbolView from here, not from expo-symbols. Android's twin is symbol.android.tsx.
import { SymbolView as ExpoSymbolView, type SymbolViewProps } from 'expo-symbols';

import type { SFSymbol } from './symbol-names';

export type { SFSymbol };
export type IconProps = Omit<SymbolViewProps, 'name'> & { name: SFSymbol };

export function SymbolView(props: IconProps) {
  return <ExpoSymbolView {...props} />;
}
