import * as Haptics from 'expo-haptics';
import { Children, useEffect, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text as RNText,
  View,
  type TextProps as RNTextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SymbolView, type SFSymbol } from '@/components/symbol';
import { ANDROID, COLUMN, radius, space, usePalette, type Palette } from '@/theme';

/** `bare`: a screen with no header above it. The iPhone moves the content below the status bar by itself; Android doesn't. */
export function Screen({ children, footer, tabs, bare = tabs }: { children: ReactNode; footer?: ReactNode; tabs?: boolean; bare?: boolean }) {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  // Android draws the app behind the status bar and the navigation buttons, and leaves the space for them to us.
  // On a tab, the tab bar already sits above the navigation buttons.
  const android = ANDROID ? { paddingTop: space.md, paddingBottom: space.xl + (tabs || footer ? 0 : insets.bottom) } : null;
  return (
    <KeyboardAvoidingView
      behavior="padding"
      keyboardVerticalOffset={ANDROID ? (bare ? 0 : insets.top + 56) : insets.top + 44}
      style={{ flex: 1, backgroundColor: c.canvas }}>
      {/* A fixed strip, so what scrolls doesn't run under the clock. */}
      {ANDROID && bare ? <View style={{ height: insets.top }} /> : null}
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={[styles.screen, tabs && { paddingBottom: 120 }, android]}>
        {children}
      </ScrollView>
      {footer ? (
        <View style={[styles.footer, { borderColor: c.border, backgroundColor: c.canvas }, ANDROID && { paddingBottom: insets.bottom + space.md }]}>
          <View style={styles.footerInner}>{footer}</View>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

type TextProps = { children: ReactNode; style?: TextStyle; selectable?: boolean };

// Hanken Grotesk, the test build's typeface. Custom fonts on iOS need one family per weight,
// so the weight in the style picks the family. Use Text from here, not from react-native.
const FAMILY: Record<string, string> = {
  '400': 'HankenGrotesk_400Regular',
  '500': 'HankenGrotesk_500Medium',
  '600': 'HankenGrotesk_600SemiBold',
  '700': 'HankenGrotesk_700Bold',
};
export function Text({ style, ...rest }: RNTextProps) {
  const flat = StyleSheet.flatten(style) ?? {};
  const w = String(flat.fontWeight ?? '400')
    .replace('normal', '400')
    .replace('bold', '700');
  const fontFamily = FAMILY[w] ?? FAMILY[Number(w) >= 600 ? '700' : '400'];
  return <RNText maxFontSizeMultiplier={1.6} {...rest} style={[style, { fontFamily, fontWeight: undefined }]} />;
}

export function Title({ children, style }: TextProps) {
  const c = usePalette();
  return (
    <Text accessibilityRole="header" maxFontSizeMultiplier={1.3} style={[styles.title, { color: c.text }, style]}>
      {children}
    </Text>
  );
}

export function Heading({ children, style }: TextProps) {
  const c = usePalette();
  return (
    <Text accessibilityRole="header" style={[styles.heading, { color: c.text }, style]}>
      {children}
    </Text>
  );
}

/** `aloud`: what VoiceOver says instead, when the text on screen is shorthand. */
export function Body({ children, style, muted, selectable, aloud }: TextProps & { muted?: boolean; aloud?: string }) {
  const c = usePalette();
  return (
    <Text accessibilityLabel={aloud} selectable={selectable} style={[styles.body, { color: muted ? c.text2 : c.text }, style]}>
      {children}
    </Text>
  );
}

type ButtonProps = {
  title: string;
  onPress(): void;
  kind?: 'primary' | 'secondary' | 'plain';
  busy?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
};

export function Button({ title, onPress, kind = 'primary', busy, disabled, style, icon }: ButtonProps & { icon?: SFSymbol }) {
  const c = usePalette();
  const bg = kind === 'primary' ? c.accent : kind === 'secondary' ? c.accentSubtle : 'transparent';
  const fg = kind === 'primary' ? c.onAccent : c.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }}
      disabled={disabled || busy}
      onPress={() => {
        Haptics.selectionAsync();
        onPress();
      }}
      style={({ pressed }) => [styles.button, { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.75 : 1 }, style]}>
      {busy ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {icon ? <SymbolView name={icon} size={20} tintColor={fg} /> : null}
          {/* Android shrinks text that already fits and leaves it off-centre, so there a long title wraps instead. */}
          <Text
            maxFontSizeMultiplier={1.3}
            numberOfLines={ANDROID ? 2 : 1}
            adjustsFontSizeToFit={!ANDROID}
            style={[styles.buttonText, { color: fg }, ANDROID && { textAlign: 'center', flexShrink: 1 }]}>
            {title}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const c = usePalette();
  return <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }, style]}>{children}</View>;
}

type Tone = 'ok' | 'warn' | 'bad' | 'info';
const tone = (c: Palette, t: Tone) =>
  t === 'ok' ? [c.okBg, c.ok] : t === 'warn' ? [c.warnBg, c.warn] : t === 'bad' ? [c.badBg, c.bad] : [c.accentSubtle, c.accent];

export function Badge({ label, kind = 'info' }: { label: string; kind?: Tone }) {
  const c = usePalette();
  const [bg, fg] = tone(c, kind);
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.badgeText, { color: fg }]}>{label}</Text>
    </View>
  );
}

/** VoiceOver says this when it appears. (accessibilityLiveRegion does that on Android only.) */
export function useAnnounce(text: string | null) {
  useEffect(() => {
    if (text) AccessibilityInfo.announceForAccessibility(text);
  }, [text]);
}

type NoticeProps = { title: string; children?: ReactNode; kind?: Tone; announce?: boolean };

/** `announce`: for a notice that appears while the person is on the screen, away from where they are. */
export function Notice({ title, children, kind = 'info', announce = false }: NoticeProps) {
  const c = usePalette();
  const [bg, fg] = tone(c, kind);
  // "Until the {store} plans" arrives as several pieces of text, not one.
  const pieces = Children.toArray(children);
  const text = pieces.every((x) => typeof x === 'string' || typeof x === 'number');
  useAnnounce(announce ? `${title}. ${text ? pieces.join('') : ''}` : null);
  return (
    <View style={[styles.notice, { backgroundColor: bg }]}>
      <Text accessibilityRole="header" style={[styles.noticeTitle, { color: fg }]}>
        {title}
      </Text>
      {children && text ? <Text style={[styles.body, { color: c.text }]}>{children}</Text> : children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { padding: space.md, gap: space.md, paddingBottom: space.xl, width: '100%', maxWidth: COLUMN + 2 * space.md, alignSelf: 'center' },
  footerInner: { width: '100%', maxWidth: COLUMN, alignSelf: 'center', gap: space.sm },
  footer: { padding: space.md, paddingBottom: space.xl, gap: space.sm, borderTopWidth: StyleSheet.hairlineWidth },
  title: { fontSize: 30, fontWeight: '700', letterSpacing: -0.3 },
  heading: { fontSize: 19, fontWeight: '600' },
  body: { fontSize: 17, lineHeight: 24 },
  button: { minHeight: 54, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.md, borderCurve: 'continuous' },
  buttonText: { fontSize: 17, fontWeight: '600' },
  card: { borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, padding: space.md, gap: space.sm, borderCurve: 'continuous' },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.pill },
  badgeText: { fontSize: 13, fontWeight: '600' },
  notice: { borderRadius: radius.md, padding: space.md, gap: space.xs, borderCurve: 'continuous' },
  noticeTitle: { fontSize: 15, fontWeight: '700' },
});

/** A bullet line with a hanging indent: wrapped lines start under the text, not under the bullet. */
export function Bullet({ children, marker = '•' }: { children: ReactNode; marker?: string }) {
  const c = usePalette();
  // Read as one item, the number with its step.
  const whole = typeof children === 'string' ? (marker === '•' ? children : `${marker} ${children}`) : undefined;
  return (
    <View accessible={!!whole} accessibilityLabel={whole} style={{ flexDirection: 'row', gap: space.sm }}>
      <Text
        accessibilityElementsHidden={marker === '•'}
        importantForAccessibility={marker === '•' ? 'no-hide-descendants' : 'auto'}
        style={[styles.body, { color: c.text, minWidth: marker === '•' ? undefined : 22 }]}>
        {marker}
      </Text>
      <Text style={[styles.body, { color: c.text, flex: 1 }]}>{children}</Text>
    </View>
  );
}
