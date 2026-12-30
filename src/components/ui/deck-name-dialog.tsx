import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  TextInput,
  View,
} from 'react-native';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { colors, fonts } from '@/theme/colors';

export type DeckNameDialogProps = {
  visible: boolean;
  initialName?: string;
  submitLabel: string;
  onSave: (name: string) => void | Promise<void>;
  onClose: () => void;
};

/** Deck name prompt as a centered Modal dialog. Used for both "create deck"
 *  (home FAB) and "rename deck" (deck preview kebab).
 *
 *  Reverted from @gorhom/bottom-sheet: the modal never rendered on this
 *  app's stack (present() fired, ref valid, zero errors — suspected
 *  Reanimated 4 / Fabric / RN 0.88 interaction). Plain RN Modal with
 *  KeyboardAvoidingView handles the input-above-keyboard case reliably.
 *  Follows the ConfirmDialog pattern: transparent fade Modal, backdrop
 *  Pressable as sibling of the card, outside tap cancels.
 *
 *  The name field resets each time the dialog opens (key on `visible`
 *  remounts the inner content), so every open starts fresh with the
 *  current `initialName`. */
export function DeckNameDialog({
  visible,
  initialName = '',
  submitLabel,
  onSave,
  onClose,
}: DeckNameDialogProps) {
  const [name, setName] = useState(initialName);
  const [prevVisible, setPrevVisible] = useState(visible);

  // Adjust state during render (React-recommended pattern) — reset the name
  // field each time the dialog transitions from hidden to visible.
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setName(initialName);
    }
  }

  const canSave = name.trim().length > 0;

  const handleSave = () => {
    if (!canSave) return;
    void onSave(name.trim());
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        className="flex-1 items-center justify-center px-8">
        <Pressable
          accessibilityLabel="Dismiss dialog"
          onPress={onClose}
          className="absolute inset-0 bg-background opacity-70"
        />
        <View className="w-full max-w-sm gap-3 rounded-card border border-border bg-surface-elevated p-5">
          <AppText variant="subtitle">{submitLabel}</AppText>
          <View className="gap-2">
            <AppText variant="label">Deck name</AppText>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Deck name"
              placeholderTextColor={colors.textMuted}
              autoFocus
              autoCorrect={false}
              onSubmitEditing={handleSave}
              returnKeyType="done"
              style={{
                minHeight: 44,
                borderRadius: 12,
                backgroundColor: colors.surface,
                paddingHorizontal: 12,
                color: colors.textPrimary,
                fontSize: 16,
                fontFamily: fonts.jbRegular,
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
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
