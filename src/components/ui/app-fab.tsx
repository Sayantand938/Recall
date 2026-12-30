import { Ionicons } from '@expo/vector-icons';
import { Pressable } from 'react-native';

import { colors } from '@/theme/colors';

export type AppFabProps = {
  onPress: () => void;
  accessibilityLabel: string;
};

/** Floating action button (56pt, white on OLED black). Square with 25%
 *  rounded corners (14px radius on the 56pt side — rounded-fab token),
 *  not a circle. Hide it while the keyboard is open on text-input
 *  screens so it never floats over keys. */
export function AppFab({ onPress, accessibilityLabel }: AppFabProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      className="absolute bottom-6 right-5 h-14 w-14 items-center justify-center rounded-fab bg-primary active:scale-95">
      <Ionicons name="add" size={28} color={colors.onPrimary} />
    </Pressable>
  );
}
