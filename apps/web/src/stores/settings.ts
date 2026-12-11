import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type TextSize = 'standard' | 'large' | 'x-large';
export type Contrast = 'standard' | 'high';
export type Spacing = 'standard' | 'wide';
export type CaptionSize = 'standard' | 'large' | 'x-large';
export type LessonMode = 'listen' | 'captions';

export interface Settings {
  textSize: TextSize;
  contrast: Contrast;
  spacing: Spacing;
  captionSize: CaptionSize;
  /** Dyslexia-friendly profile: wider spacing, shorter lines, no ruled lines. */
  dyslexia: boolean;
  /** Show read-aloud controls (text to speech) across the app. */
  readAloud: boolean;
  speechRate: number;
  /** SpeechSynthesisVoice.voiceURI, or null for the browser default. */
  voiceURI: string | null;
  lessonMode: LessonMode;
  /** Pre-written tutor answers appear word by word at reading pace (off with reduced motion). */
  typeOutAnswers: boolean;
}

export type DisplaySettings = Pick<
  Settings,
  'textSize' | 'contrast' | 'spacing' | 'captionSize' | 'dyslexia'
>;

interface SettingsStore extends Settings {
  update: (patch: Partial<Settings>) => void;
  reset: () => void;
}

export const SPEECH_RATES = [0.75, 1, 1.25, 1.5] as const;

export const defaultSettings: Settings = {
  textSize: 'standard',
  contrast: 'standard',
  spacing: 'standard',
  captionSize: 'standard',
  dyslexia: false,
  readAloud: false,
  speechRate: 1,
  voiceURI: null,
  lessonMode: 'listen',
  typeOutAnswers: true,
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
    // Settings added later are filled from the defaults by persist's shallow merge.
    { name: 'saha.settings', version: 1 },
  ),
);

/** Mirrors display settings onto <html> data attributes, which tokens.css reads. */
export function applySettings(settings: DisplaySettings, root: HTMLElement): void {
  root.dataset.textSize = settings.textSize;
  root.dataset.contrast = settings.contrast;
  root.dataset.spacing = settings.spacing;
  root.dataset.captionSize = settings.captionSize;
  root.dataset.dyslexia = String(settings.dyslexia);
}
