import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { useStore } from '@/lib/store';
import { DEVICE, radius, space, useLayout, usePalette, type AppearanceChoice } from '@/theme';

const OPTIONS: [AppearanceChoice, string, string][] = [
  ['system', 'System', `System, matches your ${DEVICE}’s setting`],
  ['light', 'Light', 'Light'],
  ['dark', 'Dark', 'Dark'],
];

/** System, light or dark. The whole app changes as soon as one is picked. */
export function AppearancePicker() {
  const c = usePalette();
  const { fontScale } = useLayout();
  const { prefs, setPrefs } = useStore();
  return (
    // Large text: one under the other, so no word is cut.
    <View style={{ flexDirection: fontScale > 1.3 ? 'column' : 'row', gap: space.sm }} accessibilityRole="radiogroup" accessibilityLabel="Appearance">
      {OPTIONS.map(([v, label, aloud]) => {
        const on = prefs.appearance === v;
        return (
          <Pressable
            key={v}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={aloud}
            onPress={() => setPrefs({ appearance: v })}
            style={[
              styles.option,
              fontScale > 1.3 ? null : { flex: 1 },
              { borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSubtle : c.surface },
            ]}>
            <Text style={{ color: on ? c.accent : c.text2, fontWeight: '600', fontSize: 17 }}>
              {on ? '✓ ' : ''}
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  option: {
    minHeight: 48,
    borderWidth: 2,
    borderRadius: radius.md,
    paddingVertical: space.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderCurve: 'continuous',
  },
});
