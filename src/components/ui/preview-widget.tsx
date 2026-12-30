import type { ReactNode } from 'react';
import { View } from 'react-native';

import { AppText } from './app-text';

export type PreviewWidgetProps = {
  title: string;
  children: ReactNode;
};

/** Labeled widget shell for preview pages: a titled surface box.
 *  Content inside is real repository data. */
export function PreviewWidget({ title, children }: PreviewWidgetProps) {
  return (
    <View className="gap-2 rounded-widget border border-border bg-surface px-4 py-4">
      <AppText variant="label">{title}</AppText>
      {children}
    </View>
  );
}
