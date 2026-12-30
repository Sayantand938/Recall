import { memo } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { colors, flagColors } from '@/theme/colors';

export type CardFlag = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type FlagIconProps = {
  flag: number;
  size?: number;
};

export type CardFlagPickerProps = {
  selectedFlag: number;
  onSelect: (flag: number) => void;
  disabled?: boolean;
};

/** Anki-style flag colors. Index 0 = no flag; 1-7 = colored flags.
 *  These are the only non-gray colors in the app (semantic indicators).
 *  Values come from the token source (tokens.json -> flagColors). */
const FLAG_COLORS: Record<number, string> = {
  1: flagColors.red,
  2: flagColors.orange,
  3: flagColors.green,
  4: flagColors.blue,
  5: flagColors.pink,
  6: flagColors.turquoise,
  7: flagColors.purple,
};

const FLAG_LABELS: Record<number, string> = {
  0: 'No flag',
  1: 'Red flag',
  2: 'Orange flag',
  3: 'Green flag',
  4: 'Blue flag',
  5: 'Pink flag',
  6: 'Turquoise flag',
  7: 'Purple flag',
};

/** Single flag indicator — used to show a card's current flag in lists.
 *  Flag 0 renders as an outline circle; flags 1-7 as filled circles. */
export function FlagIcon({ flag, size = 16 }: FlagIconProps) {
  if (flag === 0) {
    return (
      <Ionicons
        name="flag-outline"
        size={size}
        color={colors.textMuted}
      />
    );
  }
  return (
    <Ionicons
      name="flag"
      size={size}
      color={FLAG_COLORS[flag] ?? colors.textMuted}
    />
  );
}

/** Horizontal row of Anki-style flag buttons for marking a card.
 *  Flag 0 = no flag (outline), flags 1-7 = colored flags.
 *  Colors are semantic indicators — the only non-gray colors in the theme. */
export const CardFlagPicker = memo(function CardFlagPicker({
  selectedFlag,
  onSelect,
  disabled = false,
}: CardFlagPickerProps) {
  return (
    <View className="flex-row items-center justify-between gap-1">
      {Object.keys(FLAG_LABELS).map((key) => {
        const flag = Number(key);
        const isSelected = selectedFlag === flag;
        return (
          <Pressable
            key={flag}
            accessibilityRole="button"
            accessibilityLabel={FLAG_LABELS[flag]}
            accessibilityState={{ disabled, selected: isSelected }}
            disabled={disabled}
            onPress={() => onSelect(flag)}
            className={`h-11 flex-1 items-center justify-center rounded-widget active:opacity-70 ${
              isSelected ? 'bg-surface-elevated' : 'bg-surface'
            } ${disabled ? 'opacity-50' : ''}`}>
            <FlagIcon flag={flag} size={20} />
            {isSelected ? (
              <View
                className="absolute bottom-1 h-1 w-1 rounded-full"
                style={{
                  backgroundColor:
                    flag === 0 ? colors.textPrimary : FLAG_COLORS[flag],
                }}
              />
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
});
