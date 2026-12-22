import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { LogBox, useColorScheme } from 'react-native';

import { StoreProvider, useStore } from '@/lib/store';
import { usePalette } from '@/theme';

SplashScreen.preventAutoHideAsync();
// Dev builds only: the live-reload socket to Metro fails on Rick's Mac and its banner covers the tab bar.
// Reloading the app still picks up new code. Other warnings still show.
LogBox.ignoreLogs(['Cannot connect to Expo CLI']);

function Routes() {
  const { ready, session } = useStore();
  const c = usePalette();
  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;
  return (
    <Stack
      screenOptions={{
        headerTintColor: c.accent,
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: c.canvas },
      }}>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="welcome" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="who" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="day" options={{ presentation: 'modal', title: 'Your day' }} />
        <Stack.Screen name="scan" options={{ presentation: 'modal', title: 'Add your exercise sheet' }} />
        <Stack.Screen name="paywall" options={{ presentation: 'modal', title: '' }} />
        <Stack.Screen name="session" options={{ presentation: 'fullScreenModal', headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="exercise/[id]" options={{ title: '' }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const scheme = useColorScheme();
  return (
    <ThemeProvider value={scheme === 'dark' ? DarkTheme : DefaultTheme}>
      <StoreProvider>
        <Routes />
      </StoreProvider>
    </ThemeProvider>
  );
}
