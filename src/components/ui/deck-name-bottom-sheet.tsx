import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import {
  BottomSheet,
  BottomSheetView,
  type BottomSheetMethods,
} from '@expo/ui/community/bottom-sheet';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { LabeledInput } from '@/components/ui/labeled-input';
import { colors } from '@/theme/colors';

export type DeckNameBottomSheetProps = {
  visible: boolean;
  initialName?: string;
  submitLabel: string;
  onSave: (name: string) => void | Promise<void>;
  onClose: () => void;
};

/** Deck name prompt as a native bottom sheet (@expo/ui community BottomSheet)
 *  instead of a full-screen modal route. Used for both "create deck" (home
 *  FAB) and "rename deck" (deck preview kebab). The sheet starts closed
 *  (index -1) and the `visible` prop drives present()/close() imperatively;
 *  swipe-down or scrim-tap fires onClose so parent state stays in sync.
 *
 *  Two snap points because Android maps a single snap point to full-height.
 *  Name state resets from `initialName` each time the sheet opens. */
export function DeckNameBottomSheet({
  visible,
  initialName = '',
  submitLabel,
  onSave,
  onClose,
}: DeckNameBottomSheetProps) {
  const sheetRef = useRef<BottomSheetMethods>(null);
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
      sheetRef.current?.close();
    }
  }, [visible]);

  const canSave = name.trim().length > 0;

  const handleSave = () => {
    if (!canSave) return;
    void onSave(name.trim());
    onClose();
  };

  return (
    <BottomSheet
      ref={sheetRef}
      index={-1}
      snapPoints={['50%', '90%']}
      enablePanDownToClose
      onClose={onClose}
      backgroundStyle={{ backgroundColor: colors.surfaceElevated }}>
      <BottomSheetView style={{ paddingHorizontal: 20, paddingBottom: 24, gap: 12 }}>
        <AppText variant="subtitle">{submitLabel}</AppText>
        <LabeledInput
          label="Deck name"
          value={name}
          onChangeText={setName}
          placeholder="Deck name"
          autoFocus
        />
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
    </BottomSheet>
  );
}
