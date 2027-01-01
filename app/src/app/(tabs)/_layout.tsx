import { NativeTabs } from 'expo-router/native-tabs';

import { ANDROID, usePalette } from '@/theme';

export default function TabsLayout() {
  const c = usePalette();
  return (
    <NativeTabs
      tintColor={c.accent}
      {...(ANDROID && {
        backgroundColor: c.surface,
        indicatorColor: c.accentSubtle,
        iconColor: { default: c.text2, selected: c.accent },
        labelStyle: { default: { color: c.text2 }, selected: { color: c.accent } },
      })}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Today</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="figure.cooldown" md="self_improvement" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="plan">
        <NativeTabs.Trigger.Label>My plan</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="list.bullet.clipboard" md="assignment" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="gearshape" md="settings" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
