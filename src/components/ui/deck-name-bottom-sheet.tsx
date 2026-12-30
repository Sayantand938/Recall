import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetTextInput,
  BottomSheetView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { colors } from '@/theme/colors';

export type DeckNameBottomSheetProps = {
  visible: boolean;
  initialName?: string;
  submitLabel: string;
  onSave: (name: string) => void | Promise<void>;
  onClose: () => void;
};

/** Deck name prompt as a bottom sheet (@gorhom/bottom-sheet) instead of a
 *  full-screen modal route. Used for both "create deck" (home FAB) and
 *  "rename deck" (deck preview kebab).
 *
 *  Switched from @expo/ui/community/bottom-sheet because it does NOT handle
 *  keyboard avoidance natively ("keyboard behavior accepted for API
 *  compatibility but does not change behavior" — Expo docs). @gorhom provides
 *  BottomSheetTextInput with built-in keyboard handling, plus NativeWind
 *  className support on all sub-components.
 *
 *  BottomSheetModal (not BottomSheet) renders in a portal with a backdrop,
 *  so it works from any screen without being clipped by parent views.
 *  The `visible` prop drives present()/dismiss() imperatively; swipe-down
 *  or backdrop-tap fires onClose so parent state stays in sync.
 *
 *  keyboardBehavior="interactive" lets the user drag the sheet while the
 *  keyboard is open. keyboardBlurBehavior="restore" re-opens the sheet
 *  after the keyboard dismisses. */
export function DeckNameBottomSheet({
  visible,
  initialName = '',
  submitLabel,
  onSave,
  onClose,
}: DeckNameBottomSheetProps) {
  const sheetRef = useRef<React.ComponentRef<typeof BottomSheetModal>>(null);
  const [name, setName] = useState(initialName);
  const [prevVisible, setPrevVisible] = useState(visible);

  // Adjust state during render (React-recommended pattern) — reset the name
  // field each time the sheet transitions from hidden to visible, so every
  // open starts fresh with the current `initialName`.
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setName(initialName);
    }
  }

  useEffect(() => {
    if (visible) {
      sheetRef.current?.present();
    } else {
      sheetRef.current?.dismiss();
    }
  }, [visible]);

  const snapPoints = useMemo(() => ['50%', '90%'], []);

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

  const canSave = name.trim().length > 0;

  const handleSave = () => {
    if (!canSave) return;
    void onSave(name.trim());
    onClose();
  };

  return (
    <BottomSheetModal
      ref={sheetRef}
      snapPoints={snapPoints}
      enablePanDownToClose
      onDismiss={onClose}
      backdropComponent={renderBackdrop}
      backgroundStyle={{ backgroundColor: colors.surfaceElevated }}
      handleIndicatorStyle={{ backgroundColor: colors.textMuted }}
      keyboardBehavior="interactive"
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustResize"
    >
      <BottomSheetView style={{ paddingHorizontal: 20, paddingBottom: 24, gap: 12 }}>
        <AppText variant="subtitle">{submitLabel}</AppText>
        <View className="gap-2">
          <AppText variant="label">Deck name</AppText>
          <BottomSheetTextInput
            value={name}
            onChangeText={setName}
            placeholder="Deck name"
            placeholderTextColor={colors.textMuted}
            autoFocus
            autoCorrect={false}
            style={{
              minHeight: 44,
              borderRadius: 12,
              backgroundColor: colors.surface,
              paddingHorizontal: 12,
              color: colors.textPrimary,
              fontSize: 16,
            }}
          />
        </View>
        <View className="flex-row gap-2 pt-2">
          <View className="flex-1">
            <AppButton label="Cancel" variant="secondary" onPress={onClose} />
          </View>
          <View className="flex-1">
            <AppButton
              label={submitLabel}
              variant="primary"
              disabled={!canSave}
              onPress={handleSave}
            />
          </View>
        </View>
      </BottomSheetView>
    </BottomSheetModal>
  );
}
