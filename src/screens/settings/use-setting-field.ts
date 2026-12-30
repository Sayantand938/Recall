import { useEffect, useState } from 'react';

/** Parse a whole-number text input within [min, max]; null when invalid. */
export function parseWholeNumber(input: string, min: number, max: number): number | null {
  const trimmed = input.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number.parseInt(trimmed, 10);
  return value >= min && value <= max ? value : null;
}

export type SettingFieldOptions<T> = {
  load: () => Promise<T>;
  save: (value: T) => Promise<void>;
  toInput: (value: T) => string;
  /** Parse the raw input; null means invalid. */
  fromInput: (input: string) => T | null;
};

export type SettingField<T> = {
  /** Persisted value, or null while loading / after a load error. */
  persisted: T | null;
  input: string;
  loadError: boolean;
  saving: boolean;
  savedFlash: boolean;
  /** Parsed input value, or null when the input is invalid. */
  parsed: T | null;
  isDirty: boolean;
  handleChangeText: (value: string) => void;
  handleSave: () => void;
};

/** Load-once plus edit → validate → save state for one settings section.
 *  Callers pass module-level option objects so the load effect runs once. */
export function useSettingField<T>(options: SettingFieldOptions<T>): SettingField<T> {
  const { load, save, toInput, fromInput } = options;
  const [persisted, setPersisted] = useState<T | null>(null);
  const [input, setInput] = useState('');
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);

  useEffect(() => {
    let cancelled = false;
    load()
      .then((value) => {
        if (cancelled) return;
        setPersisted(value);
        setInput(toInput(value));
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [load, toInput]);

  const parsed = fromInput(input);
  const isDirty = parsed !== null && persisted !== null && !Object.is(parsed, persisted);

  const handleChangeText = (value: string) => {
    setInput(value);
    setSavedFlash(false);
  };

  const handleSave = () => {
    if (parsed === null || !isDirty || saving) return;
    setSaving(true);
    void save(parsed)
      .then(() => {
        setPersisted(parsed);
        setSavedFlash(true);
      })
      .finally(() => setSaving(false));
  };

  return {
    persisted,
    input,
    loadError,
    saving,
    savedFlash,
    parsed,
    isDirty,
    handleChangeText,
    handleSave,
  };
}
