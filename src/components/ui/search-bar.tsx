import { Ionicons } from '@expo/vector-icons';
import { Pressable, TextInput, View } from 'react-native';

import { colors } from '@/theme/colors';

export type SearchBarProps = {
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
};

/** Stub search field: filters the stub cards client-side. Minimum 44pt
 *  touch targets; icon/placeholder colors read from the token source. */
export function SearchBar({ value, onChangeText, placeholder = 'Search cards' }: SearchBarProps) {
  return (
    <View className="min-h-11 flex-row items-center gap-2 rounded-button border border-border bg-surface px-3">
      <Ionicons name="search" size={20} color={colors.textSecondary} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        returnKeyType="search"
        autoCorrect={false}
        className="flex-1 text-base text-text-primary"
      />
      {value.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          onPress={() => onChangeText('')}
          className="min-h-11 min-w-11 items-center justify-center active:opacity-70">
          <Ionicons name="close-circle" size={20} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}
