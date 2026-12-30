// The time a screen is showing. React Compiler keeps anything worked out from `new Date()` until one of its inputs changes,
// so a screen left open overnight would keep yesterday's greeting and session count. Pass this in instead.
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState } from 'react-native';

/** Now, read again each time the screen or the app comes back into view. */
export function useNow() {
  const [now, setNow] = useState(() => new Date());
  useFocusEffect(
    useCallback(() => {
      setNow(new Date());
      const sub = AppState.addEventListener('change', (s) => {
        if (s === 'active') setNow(new Date());
      });
      return () => sub.remove();
    }, []),
  );
  return now;
}
