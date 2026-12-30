import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { AppText } from '@/components/ui/app-text';
import { colors } from '@/theme/colors';

/** Icon + value + label stat card for detail screen stat rows. Borderless
 *  elevated (surfaceElevated against OLED background). When `highlight` is
 *  set and the value is > 0, the number renders in bold white — signaling
 *  actionable data (e.g. due cards waiting for review). */
export function StatCard({
  icon,
  label,
  value,
  highlight = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: number;
  highlight?: boolean;
}) {
  const showHighlight = highlight && value > 0;
  return (
    <View className="flex-1 items-center gap-2 rounded-card bg-surface-elevated px-3 py-4">
      <Ionicons
        name={icon}
        size={20}
        color={showHighlight ? colors.textPrimary : colors.textMuted}
      />
      <AppText
        className={
          showHighlight
            ? 'text-2xl font-jb-bold text-text-primary'
            : 'text-2xl font-jb-semibold text-text-secondary'
        }
        style={{ fontVariant: ['tabular-nums'] }}
      >
        {value}
      </AppText>
      <AppText variant="label">{label}</AppText>
    </View>
  );
}

/** Icon + label + value row for activity/detail lists. Label is muted,
 *  value is primary — scannable key-value pair with a leading icon. */
export function ActivityRow({
  icon,
  label,
  value,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
}) {
  return (
    <View className="flex-row items-center gap-3">
      <Ionicons name={icon} size={16} color={colors.textMuted} />
      <AppText variant="small" className="flex-1">
        {label}
      </AppText>
      <AppText variant="small" className="text-text-primary">
        {value}
      </AppText>
    </View>
  );
}
