import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';

import { Thumb } from '@/components/demo';
import { useLibrary } from '@/lib/library';
import { useStore, type Demonstrator } from '@/lib/store';
import { radius, space, usePalette } from '@/theme';

/** Woman or man, each shown doing heel slides. */
export function WhoPicker() {
  const c = usePalette();
  const lib = useLibrary();
  const { prefs, setPrefs } = useStore();
  const opts: [Demonstrator, string][] = [
    ['w', 'Woman'],
    ['m', 'Man'],
  ];
  return (
    <View style={{ flexDirection: 'row', gap: space.sm }} accessibilityRole="radiogroup" accessibilityLabel="Who demonstrates the exercises">
      {opts.map(([v, label]) => {
        const on = prefs.demonstrator === v;
        return (
          <Pressable
            key={v}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={label}
            onPress={() => setPrefs({ demonstrator: v })}
            style={[styles.option, { borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSubtle : c.surface }]}>
            <Thumb exercise={lib?.['p-heel']} who={v} size={140} />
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
  option: { flex: 1, borderWidth: 2, borderRadius: radius.lg, padding: space.sm, alignItems: 'center', gap: space.sm, borderCurve: 'continuous' },
});
