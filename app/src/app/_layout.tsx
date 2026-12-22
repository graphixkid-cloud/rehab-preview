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

// The order follows the Figma "Patient flow": no account up front. Scan, check, first session free,
// then save the plan with an account, reminders, sharing with the PT, and the paywall before session 2.
function Routes() {
  const { ready } = useStore();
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
        headerShadowVisible: false,
        headerStyle: { backgroundColor: c.canvas },
        headerTitle: '',
        contentStyle: { backgroundColor: c.canvas },
      }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="welcome" options={{ headerShown: false, animation: 'fade' }} />
      <Stack.Screen name="camera" />
      <Stack.Screen name="scan" options={{ gestureEnabled: false }} />
      <Stack.Screen name="setup" />
      <Stack.Screen name="session" options={{ presentation: 'fullScreenModal', headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="save-plan" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="day" />
      <Stack.Screen name="share" />
      <Stack.Screen name="paywall" options={{ presentation: 'modal', headerShown: false }} />
      <Stack.Screen name="exercise/[id]" />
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
