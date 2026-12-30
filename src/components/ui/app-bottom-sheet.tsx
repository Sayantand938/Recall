import { BottomSheet, type BottomSheetMethods } from '@expo/ui/community/bottom-sheet';
import { forwardRef, type ReactNode } from 'react';
import { View } from 'react-native';

import { colors } from '@/theme/colors';

export type AppBottomSheetProps = {
  children: ReactNode;
  snapPoints?: number[];
  onClose?: () => void;
};

/**
 * Themed bottom sheet wrapping @expo/ui's native BottomSheet.
 *
 * Use this instead of RN Modal for all sheet-style UI (dev-dna trap #20:
 * KeyboardAvoidingView inside RN Modal breaks on edge-to-edge Android).
 * The app root is wrapped in KeyboardProvider (react-native-keyboard-controller)
 * which handles keyboard insets correctly with native sheets.
 *
 * Present via ref: sheetRef.current?.present() / sheetRef.current?.close()
 */
export const AppBottomSheet = forwardRef<BottomSheetMethods, AppBottomSheetProps>(
  function AppBottomSheet({ children, snapPoints, onClose }, ref) {
    return (
      <BottomSheet
        ref={ref}
        snapPoints={snapPoints ?? [400]}
        onClose={onClose}
        backgroundStyle={{ backgroundColor: colors.surfaceElevated }}
      >
        <View className="px-5 pb-8 pt-4">{children}</View>
      </BottomSheet>
    );
  },
);

export type { BottomSheetMethods };
