import { Pressable, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { CardFlagPicker } from '@/components/ui/card-flag-picker';
import type { Card } from '@/data/card-repository';

export type ReviewKebabMenuProps = {
  menuOpen: boolean;
  flagPickerOpen: boolean;
  undoCount: number;
  canUndoLastSession: boolean;
  card: Card | null;
  onCloseMenu: () => void;
  onUndo: () => void;
  onUndoAll: () => void;
  onUndoLastSession: () => void;
  onToggleSuspend: () => void;
  onBury: () => void;
  onOpenFlagPicker: () => void;
  onCloseFlagPicker: () => void;
  onFlagChange: (flag: number) => void;
  onOpenCardInfo: () => void;
  onEditNote: () => void;
  onDeleteNote: () => void;
};

/** Kebab menu (undo / suspend / bury / flag / card info / edit / delete)
 *  plus the flag picker overlay. Both close on outside tap via a
 *  full-screen backdrop Pressable sibling. */
export function ReviewKebabMenu({
  menuOpen,
  flagPickerOpen,
  undoCount,
  canUndoLastSession,
  card,
  onCloseMenu,
  onUndo,
  onUndoAll,
  onUndoLastSession,
  onToggleSuspend,
  onBury,
  onOpenFlagPicker,
  onCloseFlagPicker,
  onFlagChange,
  onOpenCardInfo,
  onEditNote,
  onDeleteNote,
}: ReviewKebabMenuProps) {
  return (
    <>
      {menuOpen ? (
        <>
          <Pressable
            accessibilityLabel="Close menu"
            className="absolute inset-0 z-10"
            onPress={onCloseMenu}
          />
          <View className="absolute right-5 top-24 z-20 min-w-44 rounded-widget border border-border bg-surface-elevated py-1">
            <Pressable
              accessibilityRole="menuitem"
              disabled={undoCount === 0}
              onPress={onUndo}
              className={`px-4 py-3 ${undoCount === 0 ? 'opacity-40' : 'active:opacity-70'}`}>
              <AppText variant="small">{`Undo rating (${undoCount})`}</AppText>
            </Pressable>
            {undoCount > 0 ? (
              <Pressable
                accessibilityRole="menuitem"
                onPress={onUndoAll}
                className="px-4 py-3 active:opacity-70">
                <AppText variant="small">{`Undo all (${undoCount})`}</AppText>
              </Pressable>
            ) : null}
            {canUndoLastSession ? (
              <Pressable
                accessibilityRole="menuitem"
                disabled={undoCount > 0}
                onPress={onUndoLastSession}
                className={`px-4 py-3 ${undoCount > 0 ? 'opacity-40' : 'active:opacity-70'}`}>
                <AppText variant="small">Undo last session</AppText>
              </Pressable>
            ) : null}
            {card ? (
              <>
                <Pressable
                  accessibilityRole="menuitem"
                  onPress={onToggleSuspend}
                  className="px-4 py-3 active:opacity-70">
                  <AppText variant="small">
                    {card.suspended ? 'Unsuspend card' : 'Suspend card'}
                  </AppText>
                </Pressable>
                <Pressable
                  accessibilityRole="menuitem"
                  onPress={onBury}
                  className="px-4 py-3 active:opacity-70">
                  <AppText variant="small">Bury until tomorrow</AppText>
                </Pressable>
                <Pressable
                  accessibilityRole="menuitem"
                  onPress={onOpenFlagPicker}
                  className="px-4 py-3 active:opacity-70">
                  <AppText variant="small">Set flag</AppText>
                </Pressable>
                <Pressable
                  accessibilityRole="menuitem"
                  onPress={onOpenCardInfo}
                  className="px-4 py-3 active:opacity-70">
                  <AppText variant="small">Card info</AppText>
                </Pressable>
                <Pressable
                  accessibilityRole="menuitem"
                  onPress={onEditNote}
                  className="px-4 py-3 active:opacity-70">
                  <AppText variant="small">Edit note</AppText>
                </Pressable>
                <Pressable
                  accessibilityRole="menuitem"
                  onPress={onDeleteNote}
                  className="px-4 py-3 active:opacity-70">
                  <AppText variant="small">Delete note</AppText>
                </Pressable>
              </>
            ) : null}
          </View>
        </>
      ) : null}

      {flagPickerOpen && card ? (
        <>
          <Pressable
            accessibilityLabel="Close flag picker"
            className="absolute inset-0 z-10"
            onPress={onCloseFlagPicker}
          />
          <View className="absolute bottom-24 left-5 right-5 z-20 rounded-widget border border-border bg-surface-elevated p-4">
            <AppText variant="label" className="mb-3">
              Card flag
            </AppText>
            <CardFlagPicker selectedFlag={card.flags} onSelect={onFlagChange} />
          </View>
        </>
      ) : null}
    </>
  );
}
