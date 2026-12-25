import '@/theme/global.css';
import Figtree_400Regular from '@expo-google-fonts/figtree/400Regular/Figtree_400Regular.ttf';
import Figtree_500Medium from '@expo-google-fonts/figtree/500Medium/Figtree_500Medium.ttf';
import Figtree_600SemiBold from '@expo-google-fonts/figtree/600SemiBold/Figtree_600SemiBold.ttf';
import Literata_400Regular from '@expo-google-fonts/literata/400Regular/Literata_400Regular.ttf';
import Literata_400Regular_Italic from '@expo-google-fonts/literata/400Regular_Italic/Literata_400Regular_Italic.ttf';
import Literata_600SemiBold from '@expo-google-fonts/literata/600SemiBold/Literata_600SemiBold.ttf';
import { addNetworkStateListener } from 'expo-network';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ErrorScreen } from '@/components/ui/ErrorScreen';
import { needsSignIn, useAuth } from '@/features/auth/auth.store';
import { registerBackgroundQueue } from '@/features/notes/background-queue';
import { retryOfflineTeachings, runNoteQueue, watchNoteQueue } from '@/features/notes/note-queue';
import { useSettings } from '@/features/settings/settings.store';
import { useTeachings } from '@/features/teachings/teachings.store';
import { fonts, palette } from '@/theme';

export { ErrorScreen as ErrorBoundary };

void SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [areFontsLoaded, fontError] = useFonts({
    [fonts.body]: Figtree_400Regular,
    [fonts['body-medium']]: Figtree_500Medium,
    [fonts['body-semibold']]: Figtree_600SemiBold,
    [fonts.reading]: Literata_400Regular,
    [fonts['reading-italic']]: Literata_400Regular_Italic,
    [fonts['reading-semibold']]: Literata_600SemiBold,
  });
  const isAuthLoaded = useAuth((state) => state.isLoaded);
  const mustSignIn = useAuth(needsSignIn);
  const areTeachingsLoaded = useTeachings((state) => state.isLoaded);
  const isReady = (areFontsLoaded || fontError) && isAuthLoaded && areTeachingsLoaded;

  useEffect(() => {
    void (async () => {
      const { load, isLoaded } = useTeachings.getState();
      await Promise.all([
        useAuth.getState().load(),
        useSettings.getState().load(),
        isLoaded ? undefined : load(),
      ]);
      void runNoteQueue();
      void registerBackgroundQueue();
    })();
    const stopWatching = watchNoteQueue();
    const network = addNetworkStateListener(({ isInternetReachable }) => {
      if (isInternetReachable) void retryOfflineTeachings();
    });
    return () => {
      stopWatching();
      network.remove();
    };
  }, []);

  useEffect(() => {
    if (isReady) void SplashScreen.hideAsync().catch(() => {});
  }, [isReady]);

  if (!isReady) return null;

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.page } }}
      >
        <Stack.Protected guard={mustSignIn}>
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
        <Stack.Protected guard={!mustSignIn}>
          <Stack.Screen name="index" />
          <Stack.Screen name="record" options={{ animation: 'slide_from_bottom' }} />
          <Stack.Screen name="teaching/[id]" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="keys" />
        </Stack.Protected>
      </Stack>
    </SafeAreaProvider>
  );
}
