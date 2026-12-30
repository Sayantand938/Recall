import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

export type ReviewKeyboardActions = {
  onNext: () => void;
  onSelectOption: (optionNumber: number) => void;
  onUndo: () => void;
  onToggleSuspend: () => void;
  onOpenFlagPicker: () => void;
  onCloseOverlays: () => void;
};

/** Desktop/web keyboard shortcuts mirroring the on-screen review actions.
 *  Actions are tracked in a ref so the window listener attaches once and
 *  always invokes the latest render's callbacks. */
export function useReviewKeyboard(actions: ReviewKeyboardActions): void {
  const actionsRef = useRef(actions);
  useEffect(() => {
    actionsRef.current = actions;
  }, [actions]);

  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      const current = actionsRef.current;

      if (event.key === 'Escape') {
        event.preventDefault();
        current.onCloseOverlays();
        return;
      }

      if (event.code === 'Space' || event.key === ' ') {
        event.preventDefault();
        current.onNext();
        return;
      }

      if (['1', '2', '3', '4'].includes(event.key)) {
        event.preventDefault();
        current.onSelectOption(Number(event.key));
        return;
      }

      const key = event.key.toLowerCase();
      if (key === 'u') {
        event.preventDefault();
        current.onUndo();
      } else if (key === 's') {
        event.preventDefault();
        current.onToggleSuspend();
      } else if (key === 'f') {
        event.preventDefault();
        current.onOpenFlagPicker();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
