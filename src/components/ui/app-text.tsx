import { Text, type TextProps } from 'react-native';

const variantClasses = {
  title: 'text-3xl font-jb-bold text-text-primary',
  subtitle: 'text-base font-jb-semibold text-text-primary',
  body: 'text-base font-jb-regular text-text-primary',
  small: 'text-sm font-jb-regular text-text-secondary',
  muted: 'text-sm font-jb-regular text-text-muted',
  label: 'text-xs font-jb-semibold uppercase tracking-widest text-text-muted',
} as const;

export type AppTextVariant = keyof typeof variantClasses;

export type AppTextProps = TextProps & {
  variant?: AppTextVariant;
  className?: string;
};

/** Project-owned text primitive. Colors come from tokens only — never raw hex.
 *  Every variant carries a font-jb-* class: JetBrains Mono is the app font,
 *  and weight comes from the per-weight font file (font-jb-bold etc.), never
 *  fontWeight — custom fonts don't synthesize weights reliably on Android. */
export function AppText({
  variant = 'body',
  className,
  style,
  ...rest
}: AppTextProps) {
  return <Text className={`${variantClasses[variant]} ${className ?? ''}`} style={style} {...rest} />;
}
