import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import {
  BottomSheet,
  BottomSheetView,
  type BottomSheetMethods,
} from '@expo/ui/community/bottom-sheet';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { colors } from '@/theme/colors';

export type ConfirmBottomSheetProps = {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
};

/** Bottom-sheet confirmation, the non-Modal counterpart of ConfirmDialog
 *  (dev-dna trap #20: RN Modal + keyboard traps and clashes with the OLED
 *  dark theme). Uses the @expo/ui community BottomSheet — native sheet on
 *  iOS/Android, dialog on web — started closed (index -1) and driven by
 *  the imperative present()/close() ref methods from the `visible` prop.
 *  A swipe-down or scrim-tap dismiss fires onCancel so parent state stays
 *  in sync.
 *
 *  No snapPoints: the sheet sizes to its content on both platforms
 *  (fit-to-contents), which suits a short title + message + buttons.
 *  Destructive emphasis stays monochrome per DESIGN.md — the explicit
 *  confirm label ("Delete") carries the semantics, same rationale as
 *  ConfirmDialog. BottomSheetView takes plain style (not registered in
 *  theme/interop.ts); the project's own primitives keep className. */
export function ConfirmBottomSheet({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
}: ConfirmBottomSheetProps) {
  const sheetRef = useRef<BottomSheetMethods>(null);

  useEffect(() => {
    if (visible) {
      sheetRef.current?.present();
    } else {
      sheetRef.current?.close();
    }
  }, [visible]);

  return (
    <BottomSheet
      ref={sheetRef}
      index={-1}
      enablePanDownToClose
      onClose={onCancel}
      backgroundStyle={{ backgroundColor: colors.surfaceElevated }}>
      <BottomSheetView style={{ paddingHorizontal: 20, paddingBottom: 24, gap: 12 }}>
        <AppText variant="subtitle">{title}</AppText>
        <AppText variant="small">{message}</AppText>
        <View className="flex-row gap-2 pt-2">
          <View className="flex-1">
            <AppButton label={cancelLabel} variant="secondary" onPress={onCancel} />
          </View>
          <View className="flex-1">
            <AppButton label={confirmLabel} variant="primary" onPress={onConfirm} />
          </View>
        </View>
      </BottomSheetView>
    </BottomSheet>
  );
}
