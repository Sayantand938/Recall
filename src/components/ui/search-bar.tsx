import { Ionicons } from '@expo/vector-icons';
import { Pressable, TextInput, View } from 'react-native';

import { colors } from '@/theme/colors';

export type SearchBarProps = {
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
};

/** Search field — borderless elevated (bg-surface-elevated against OLED
 *  background, no wireframe border per native-slop #9). Clear button uses
 *  surface-brighten press feedback (active:bg-surface-high) consistent with
 *  the rest of the design language, not an opacity wash (#13). */
export function SearchBar({ value, onChangeText, placeholder = 'Search cards' }: SearchBarProps) {
  return (
    <View className="min-h-11 flex-row items-center gap-2 rounded-button bg-surface-elevated px-3">
      <Ionicons name="search" size={20} color={colors.textMuted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        returnKeyType="search"
        autoCorrect={false}
        className="flex-1 text-base font-jb-regular text-text-primary"
      />
      {value.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          onPress={() => onChangeText('')}
          className="min-h-11 min-w-11 items-center justify-center rounded-button active:bg-surface-high">
          <Ionicons name="close-circle" size={20} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}
