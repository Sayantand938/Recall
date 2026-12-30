import { Modal, Pressable, View } from 'react-native';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';

export type ConfirmDialogProps = {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

/** Themed replacement for native `Alert.alert` (dev-dna ux-patterns §6):
 *  system alerts are light-themed platform UI that clashes with the OLED
 *  dark theme. RN Modal (transparent, fade) with a full-screen backdrop
 *  Pressable rendered as a sibling of the card — outside tap cancels,
 *  same hierarchy pattern as the kebab-menu backdrop.
 *
 *  Destructive emphasis stays monochrome per DESIGN.md (gray/white only,
 *  no raw hex): the confirm button always carries the theme's single
 *  high-emphasis style (solid white `primary`) and `destructive` steps the
 *  card border up from `border` to `border-text-muted`, with the explicit
 *  confirm label ("Delete") carrying the semantics. A danger hue would
 *  need a semantic token added to `src/theme/tokens.json` first. */
export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onCancel}>
      <View className="flex-1 items-center justify-center px-8">
        <Pressable
          accessibilityLabel="Dismiss dialog"
          onPress={onCancel}
          className="absolute inset-0 bg-background opacity-70"
        />
        <View
          className={`w-full max-w-sm gap-3 rounded-card border bg-surface-elevated p-5 ${
            destructive ? 'border-text-muted' : 'border-border'
          }`}>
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
        </View>
      </View>
    </Modal>
  );
}
