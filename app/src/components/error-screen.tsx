// Shown instead of a screen that broke while it was being drawn, which would otherwise close the app.
// It only draws: nothing saved on the phone is read, changed or removed here.
import { router, usePathname, type ErrorBoundaryProps } from 'expo-router';
import { View } from 'react-native';

import { SymbolView } from '@/components/symbol';
import { Body, Button, Screen, Title, useAnnounce } from '@/components/ui';
import { DEVICE, space, usePalette } from '@/theme';

// These keep the tab bar, which is the way out.
const TABS = ['/', '/plan', '/settings'];

/** One screen broke; the rest of the app still works, so there is a way out as well as another try. */
export function ScreenError({ retry }: ErrorBoundaryProps) {
  // Not router.canDismiss(): a screen that breaks as it opens isn't counted yet.
  const tab = TABS.includes(usePathname());
  return <Problem retry={retry} leave={tab ? undefined : () => router.dismissTo('/')} />;
}

/** Something around the screens broke. Trying again starts the app over from what is saved. */
export function AppError({ retry }: ErrorBoundaryProps) {
  return <Problem retry={retry} />;
}

function Problem({ retry, leave }: { retry(): void; leave?: () => void }) {
  const c = usePalette();
  useAnnounce('Something went wrong');
  return (
    <Screen tabs={!leave}>
      <View style={{ alignItems: 'center', gap: space.md, marginTop: 96, marginBottom: space.md }}>
        <SymbolView name="exclamationmark.circle" size={84} tintColor={c.text2} />
        <Title style={{ textAlign: 'center' }}>Something went wrong</Title>
        <Body style={{ textAlign: 'center' }}>{`Everything you saved is still on this ${DEVICE}.`}</Body>
        <Body muted style={{ textAlign: 'center' }}>
          {`${leave ? 'You may need to start the last step again. ' : ''}If this keeps happening, close MendPace and open it again.`}
        </Body>
      </View>
      <Button title="Try again" onPress={retry} />
      {leave ? <Button title="Leave this screen" kind="plain" onPress={leave} /> : null}
    </Screen>
  );
}
