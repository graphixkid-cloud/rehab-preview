// Android's back button or back swipe. The iPhone has neither, so there this does nothing.
import { useIsFocused } from 'expo-router';
import { useEffect, useEffectEvent } from 'react';
import { BackHandler, Platform } from 'react-native';

/** `onBack` returns true when it dealt with it, false to go back as usual. Only the screen in front is asked. */
export function useBack(onBack: () => boolean) {
  const focused = useIsFocused();
  const handle = useEffectEvent(onBack);
  useEffect(() => {
    if (Platform.OS !== 'android' || !focused) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => handle());
    return () => sub.remove();
  }, [focused]);
}
