import type { ReactNode } from 'react';
import { View } from 'react-native';

import { AppText } from './app-text';

export type PreviewWidgetProps = {
  title: string;
  children: ReactNode;
  action?: ReactNode;
};

/** Labeled section shell for preview/detail pages. Borderless elevated:
 *  `surfaceElevated` against the OLED background provides elevation through
 *  contrast alone (native-slop #9: no wireframe borders). Optional `action`
 *  renders on the trailing edge of the title row (e.g. a "View all" link). */
export function PreviewWidget({ title, children, action }: PreviewWidgetProps) {
  return (
    <View className="gap-3 rounded-widget bg-surface-elevated px-5 py-5">
      <View className="flex-row items-center justify-between">
        <AppText variant="label">{title}</AppText>
        {action}
      </View>
      {children}
    </View>
  );
}
