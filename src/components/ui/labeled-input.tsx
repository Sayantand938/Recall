import { TextInput, View, type KeyboardTypeOptions } from 'react-native';

import { colors } from '@/theme/colors';

import { AppText } from './app-text';

export type LabeledInputProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoFocus?: boolean;
};

/** Labeled text field for stub forms. Icon/placeholder colors read from the
 *  token source; all other styling is token classes. */
export function LabeledInput({
  label,
  value,
  onChangeText,
  placeholder,
  multiline = false,
  keyboardType,
  autoFocus = false,
}: LabeledInputProps) {
  return (
    <View className="gap-2">
      <AppText variant="label">{label}</AppText>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        multiline={multiline}
        keyboardType={keyboardType}
        autoFocus={autoFocus}
        autoCorrect={false}
        textAlignVertical={multiline ? 'top' : 'center'}
        className={`rounded-button border border-border bg-surface px-3 text-base font-jb-regular text-text-primary ${
          multiline ? 'min-h-24 py-3' : 'min-h-11'
        }`}
      />
    </View>
  );
}
