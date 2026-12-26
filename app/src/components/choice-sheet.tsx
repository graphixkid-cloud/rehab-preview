// A list of choices from the bottom of the screen, for Android. The iPhone uses its own action sheet (ActionSheetIOS).
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Body, Heading } from '@/components/ui';
import { COLUMN, radius, space, usePalette } from '@/theme';

type Props = { title: string; options: string[]; selected?: string; visible: boolean; onPick(i: number): void; onClose(): void };

export function ChoiceSheet({ title, options, selected, visible, onPick, onClose }: Props) {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={styles.root}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        <View style={[styles.sheet, { backgroundColor: c.surface, paddingBottom: insets.bottom + space.sm }]}>
          <Heading style={{ padding: space.md }}>{title}</Heading>
          <ScrollView>
            {options.map((o, i) => (
              <Pressable
                key={o}
                accessibilityRole="radio"
                accessibilityState={{ checked: o === selected }}
                onPress={() => onPick(i)}
                android_ripple={{ color: c.accentSubtle }}
                style={[styles.option, o === selected && { backgroundColor: c.accentSubtle }]}>
                <Body style={{ fontWeight: o === selected ? '700' : '400', color: o === selected ? c.accent : c.text }}>{o}</Body>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { maxHeight: '70%', width: '100%', maxWidth: COLUMN, alignSelf: 'center', borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, overflow: 'hidden' },
  option: { minHeight: 52, justifyContent: 'center', paddingHorizontal: space.md },
});
