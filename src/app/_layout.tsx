import '@/theme/interop';
import '@/global.css';

import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardAvoidingView, KeyboardProvider } from 'react-native-keyboard-controller';

import { colors } from '@/theme/colors';

export default function RootLayout() {
  return (
    <KeyboardProvider>
      <ThemeProvider value={DarkTheme}>
        <GestureHandlerRootView style={{ flex: 1 }}>
          <StatusBar style="light" />
          <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.textPrimary,
          headerTitleStyle: { color: colors.textPrimary },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
        }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="deck/[id]" options={{ title: 'Deck preview' }} />
        <Stack.Screen
          name="deck/new"
          options={{ title: 'New deck', presentation: 'modal' }}
        />
        <Stack.Screen
          name="deck/edit"
          options={{ title: 'Rename deck', presentation: 'modal' }}
        />
        <Stack.Screen
          name="deck/[id]/add-note"
          options={{ title: 'Add note', presentation: 'modal' }}
        />
        <Stack.Screen
          name="deck/[id]/edit-note"
          options={{ title: 'Edit note', presentation: 'modal' }}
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
          </KeyboardAvoidingView>
        </GestureHandlerRootView>
      </ThemeProvider>
    </KeyboardProvider>
  );
}
