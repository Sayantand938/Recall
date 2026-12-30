import { Pressable, Text } from 'react-native';

const variantClasses = {
  primary: 'bg-primary active:opacity-80',
  secondary: 'border border-border bg-surface-elevated active:opacity-70',
} as const;

const labelClasses = {
  primary: 'text-on-primary',
  secondary: 'text-text-primary',
} as const;

export type AppButtonProps = {
  label: string;
  onPress: () => void;
  variant?: keyof typeof variantClasses;
  className?: string;
  disabled?: boolean;
};

/** Project-owned button primitive: ≥44pt touch target, pressed feedback via
 *  `active:` variant (never a function-valued style prop with className). */
export function AppButton({
  label,
  onPress,
  variant = 'secondary',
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
      <Text className={`text-sm font-semibold ${labelClasses[variant]}`}>{label}</Text>
    </Pressable>
  );
}
