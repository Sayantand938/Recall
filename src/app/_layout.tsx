import '@/polyfills/crypto';
import '@/theme/interop';
import '@/global.css';

import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { colors } from '@/theme/colors';

/** The native root view background defaults to WHITE (#ffffff) — it peeks
 *  through during native stack transitions as a white flash. app.json
 *  `backgroundColor` covers startup; this runtime call covers Expo Go and
 *  any later theme change. Runs at module level so it applies before the
 *  first frame (expo-system-ui docs). */
SystemUI.setBackgroundColorAsync(colors.background).catch((err) =>
  console.warn('[SystemUI] setBackgroundColorAsync failed:', err),
);

/** Custom navigation theme matching the app's OLED black (#000000) exactly.
 *  The default DarkTheme uses rgb(1,1,1) which causes a visible flash during
 *  screen transitions on OLED displays. All colors match tokens.json. */
const oledTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.background,
    card: colors.background,
    text: colors.textPrimary,
    border: colors.border,
    primary: colors.primary,
  },
};

export default function RootLayout() {
  return (
    <ThemeProvider value={oledTheme}>
      <GestureHandlerRootView
        style={{ flex: 1, backgroundColor: colors.background }}>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.background },
            headerTintColor: colors.textPrimary,
            headerTitleStyle: { color: colors.textPrimary },
            headerShadowVisible: false,
            contentStyle: { backgroundColor: colors.background },
            animation: 'fade',
          }}>
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="deck/[id]" options={{ headerShown: false }} />
          <Stack.Screen
            name="deck/[id]/add-note"
            options={{ title: 'Add note', presentation: 'modal', animation: 'slide_from_bottom' }}
          />
          <Stack.Screen
            name="deck/[id]/edit-note"
            options={{ title: 'Edit note', presentation: 'modal', animation: 'slide_from_bottom' }}
          />
          <Stack.Screen name="deck/[id]/browse" options={{ title: 'Browse notes' }} />
          <Stack.Screen name="deck/[id]/note/[noteId]" options={{ title: 'Note preview' }} />
          <Stack.Screen name="deck/[id]/note/[noteId]/history" options={{ title: 'Review history' }} />
          <Stack.Screen name="deck/[id]/preview/[noteId]" options={{ title: 'Card preview' }} />
          <Stack.Screen name="deck/[id]/review" options={{ title: 'Review' }} />
          <Stack.Screen name="congratulations" options={{ headerShown: false }} />
          <Stack.Screen name="settings" options={{ title: 'Settings' }} />
          <Stack.Screen name="statistics" options={{ title: 'Statistics' }} />
          <Stack.Screen name="sync" options={{ title: 'Sync' }} />
        </Stack>
      </GestureHandlerRootView>
    </ThemeProvider>
  );
}
