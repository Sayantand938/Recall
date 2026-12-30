import { useCallback, useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';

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

/** Bottom-sheet confirmation dialog (@gorhom/bottom-sheet). Replaces the
 *  old @expo/ui community BottomSheet version — @gorhom provides proper
 *  backdrop handling, NativeWind className support, and consistent behavior
 *  across platforms.
 *
 *  Uses BottomSheetModal (portal + backdrop) so it renders above all screen
 *  content. The `visible` prop drives present()/dismiss() imperatively;
 *  swipe-down or backdrop-tap fires onCancel so parent state stays in sync.
 *
 *  No snapPoints: the sheet sizes to its content (fit-to-contents), which
 *  suits a short title + message + buttons. Destructive emphasis stays
 *  monochrome per DESIGN.md — the explicit confirm label ("Delete") carries
 *  the semantics. */
export function ConfirmBottomSheet({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
}: ConfirmBottomSheetProps) {
  const sheetRef = useRef<React.ComponentRef<typeof BottomSheetModal>>(null);

  useEffect(() => {
    if (visible) {
      sheetRef.current?.present();
    } else {
      sheetRef.current?.dismiss();
    }
  }, [visible]);

  const snapPoints = useMemo(() => ['40%'], []);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        disappearsOnIndex={-1}
        appearsOnIndex={0}
        opacity={0.6}
        pressBehavior="close"
      />
    ),
    [],
  );

  return (
    <BottomSheetModal
      ref={sheetRef}
      snapPoints={snapPoints}
      enablePanDownToClose
      onDismiss={onCancel}
      backdropComponent={renderBackdrop}
      backgroundStyle={{ backgroundColor: colors.surfaceElevated }}
      handleIndicatorStyle={{ backgroundColor: colors.textMuted }}
    >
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
    </BottomSheetModal>
  );
}
