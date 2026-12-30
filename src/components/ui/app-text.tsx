import { Text, type TextProps } from 'react-native';

const variantClasses = {
  title: 'text-3xl font-bold text-text-primary',
  subtitle: 'text-base font-semibold text-text-primary',
  body: 'text-base text-text-primary',
  small: 'text-sm text-text-secondary',
  muted: 'text-sm text-text-muted',
  label: 'text-xs font-semibold uppercase tracking-widest text-text-muted',
} as const;

export type AppTextVariant = keyof typeof variantClasses;

export type AppTextProps = TextProps & {
  variant?: AppTextVariant;
  className?: string;
};

/** Project-owned text primitive. Colors come from tokens only — never raw hex. */
export function AppText({
  variant = 'body',
  className,
  style,
  ...rest
}: AppTextProps) {
  return <Text className={`${variantClasses[variant]} ${className ?? ''}`} style={style} {...rest} />;
}
