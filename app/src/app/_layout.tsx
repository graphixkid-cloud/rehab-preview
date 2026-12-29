import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import {
  HankenGrotesk_400Regular,
  HankenGrotesk_500Medium,
  HankenGrotesk_600SemiBold,
  HankenGrotesk_700Bold,
  useFonts,
} from '@expo-google-fonts/hanken-grotesk';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { LogBox, useColorScheme, View } from 'react-native';

import { AppError, ScreenError } from '@/components/error-screen';
import { Launch, useLaunch } from '@/components/launch';
import { refreshTheme, setDarkButtonBar } from '@/lib/awake';
import { StoreProvider, useStore } from '@/lib/store';
import { usePalette } from '@/theme';

// A screen that breaks shows an error screen in its own place. Anything that breaks around the screens gets the second one.
export const unstable_settings = { screenErrorBoundary: ScreenError };
export { AppError as ErrorBoundary };

SplashScreen.preventAutoHideAsync();
// Dev builds only: the live-reload socket to Metro fails on Rick's Mac and its banner covers the tab bar.
// Reloading the app still picks up new code. Other warnings still show.
LogBox.ignoreLogs(['Cannot connect to Expo CLI', 'Sending `onAnimatedValueUpdate` with no listeners registered']);

// The order follows the Figma "Patient flow": no account up front. Scan, check, first session free,
// then save the plan with an account, reminders, sharing with the PT, and the paywall before session 2.
function Routes() {
  const { ready: stored } = useStore();
  const [fonts, fontError] = useFonts({ HankenGrotesk_400Regular, HankenGrotesk_500Medium, HankenGrotesk_600SemiBold, HankenGrotesk_700Bold });
  const ready = stored && (fonts || !!fontError);
  const c = usePalette();
  const launch = useLaunch();
  return (
    <View style={{ flex: 1, backgroundColor: launch.phase === 'gone' ? c.canvas : '#3C6351' }}>
      {ready ? <Screens overGreen={launch.phase === 'cover'} /> : null}
      {launch.phase === 'gone' ? null : <Launch go={ready} onStart={hideStatic} onLeave={launch.leave} onEnd={launch.end} />}
    </View>
  );
}

/** Both are plain green, so the swap can't be seen. With Reduce Motion the finished mark is already there, so cross-fade to it. */
function hideStatic(still: boolean) {
  if (still) SplashScreen.setOptions({ fade: true, duration: 300 });
  SplashScreen.hide();
}

function Screens({ overGreen }: { overGreen: boolean }) {
  const c = usePalette();
  const dark = useColorScheme() === 'dark';
  const darkBars = overGreen || dark;
  useEffect(() => setDarkButtonBar(darkBars), [darkBars]);
  useEffect(() => refreshTheme(), [dark, overGreen]);
  return (
    <Stack
      screenOptions={{
        // White clock and battery while the green launch screen covers the app. Not 'auto' after that: it misses the choice in Settings > Appearance.
        statusBarStyle: darkBars ? 'light' : 'dark',
        headerTintColor: c.accent,
        headerBackButtonDisplayMode: 'minimal',
        headerShadowVisible: false,
        headerStyle: { backgroundColor: c.canvas },
        headerTitle: '',
        contentStyle: { backgroundColor: c.canvas },
      }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="welcome" options={{ headerShown: false, animation: 'none' }} />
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
