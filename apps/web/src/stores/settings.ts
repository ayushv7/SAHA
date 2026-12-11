import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type TextSize = 'standard' | 'large' | 'x-large';
export type Contrast = 'standard' | 'high';
export type Spacing = 'standard' | 'wide';

export interface DisplaySettings {
  textSize: TextSize;
  contrast: Contrast;
  spacing: Spacing;
}

interface SettingsStore extends DisplaySettings {
  update: (patch: Partial<DisplaySettings>) => void;
  reset: () => void;
}

export const defaultSettings: DisplaySettings = {
  textSize: 'standard',
  contrast: 'standard',
  spacing: 'standard',
};

export const useSettings = create<SettingsStore>()(
  persist(
    (set) => ({
      ...defaultSettings,
      update: (patch) => {
        set(patch);
      },
      reset: () => {
        set(defaultSettings);
      },
    }),
    { name: 'saha.settings', version: 1 },
  ),
);

/** Mirrors settings onto <html> data attributes, which tokens.css reads. */
export function applySettings(settings: DisplaySettings, root: HTMLElement): void {
  root.dataset.textSize = settings.textSize;
  root.dataset.contrast = settings.contrast;
  root.dataset.spacing = settings.spacing;
}
