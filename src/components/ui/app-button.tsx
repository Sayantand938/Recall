import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

const variantClasses = {
  primary: 'bg-primary active:opacity-90',
  secondary: 'bg-surface-elevated active:bg-surface-high',
} as const;

const labelClasses = {
  primary: 'text-on-primary',
  secondary: 'text-text-primary',
} as const;

export type AppButtonProps = {
  label: string;
  onPress: () => void;
  variant?: keyof typeof variantClasses;
  icon?: ReactNode;
  className?: string;
  disabled?: boolean;
};

/** Project-owned button primitive: ≥44pt touch target, pressed feedback via
 *  `active:` variant (never a function-valued style prop with className).
 *  Secondary variant is borderless — elevation via surface contrast against
 *  the OLED background (native-slop #9: wireframe borders). Press brightens
 *  the surface (active:bg-surface-high) instead of an opacity wash (#13).
 *  Optional `icon` renders leading the label in a row. */
export function AppButton({
  label,
  onPress,
  variant = 'secondary',
  icon,
  className,
  disabled = false,
}: AppButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`min-h-11 items-center justify-center rounded-button px-4 py-3 ${variantClasses[variant]} ${disabled ? 'opacity-40' : ''} ${className ?? ''}`}>
      <View className="flex-row items-center gap-2">
        {icon}
        <Text className={`text-sm font-jb-semibold ${labelClasses[variant]}`}>{label}</Text>
      </View>
    </Pressable>
  );
}
