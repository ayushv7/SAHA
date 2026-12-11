import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import type { SupportId } from '../lib/alo';
import type { PathwayId } from '../lib/pathways';
import type { MotionSetting } from '../lib/motion';
import type { ThemeSetting } from '@saha/ui/theme';

export type TextSize = 'standard' | 'large' | 'x-large';
export type Contrast = 'standard' | 'high';
export type Spacing = 'standard' | 'wide';
export type ReadingWidth = 'narrow' | 'standard' | 'wide';
export type CaptionSize = 'standard' | 'large' | 'x-large';
export type LessonMode = 'listen' | 'captions' | 'concept' | 'steps';

/** Everything SAHA knows about how this learner likes to learn, saved on this device only. */
export interface LearnerProfile {
  /** Chosen at first visit; combinable, changeable any time, never a diagnosis. */
  pathways: PathwayId[];
  /** True once the learner has answered or skipped "How do you learn best?". */
  onboarded: boolean;
  /** Manual on/off choices that win over ALO's rules ("saved" level). */
  overrides: Partial<Record<SupportId, boolean>>;
  /** Choices for one chapter only, by chapter id; they win over saved ones there. */
  lessonOverrides: Record<string, Partial<Record<SupportId, boolean>>>;
  textSize: TextSize;
  contrast: Contrast;
  spacing: Spacing;
  readingWidth: ReadingWidth;
  captionSize: CaptionSize;
  /** Dyslexia-friendly display: wider spacing, shorter lines, no ruled lines. */
  dyslexia: boolean;
  /** Show read-aloud controls (text to speech) across the app. */
  readAloud: boolean;
  speechRate: number;
  /** SpeechSynthesisVoice.voiceURI, or null for the browser default. */
  voiceURI: string | null;
  /** Null: the view ALO picks from the pathways. */
  lessonMode: LessonMode | null;
  /** Pre-written tutor answers appear word by word at reading pace (off with reduced motion). */
  typeOutAnswers: boolean;
  /** Motion: auto follows the device and pathways; full, reduced or off are the learner's choice. */
  motion: MotionSetting;
  /** Light or dark paper; System follows the device. */
  theme: ThemeSetting;
  /** Sign language for the experimental sign view; null follows the school's setting. */
  signLanguage: 'isl' | 'asl' | null;
}

/** Kept for the many components that read display and speech settings. */
export type Settings = LearnerProfile;

export type DisplaySettings = Pick<
  LearnerProfile,
  'textSize' | 'contrast' | 'spacing' | 'readingWidth' | 'captionSize' | 'dyslexia'
>;

interface ProfileStore extends LearnerProfile {
  update: (patch: Partial<LearnerProfile>) => void;
  /** Resets display and lesson settings; keeps the chosen pathways. */
  reset: () => void;
}

export const SPEECH_RATES = [0.75, 1, 1.25, 1.5] as const;

export const defaultProfile: LearnerProfile = {
  pathways: [],
  onboarded: false,
  overrides: {},
  lessonOverrides: {},
  textSize: 'standard',
  contrast: 'standard',
  spacing: 'standard',
  readingWidth: 'standard',
  captionSize: 'standard',
  dyslexia: false,
  readAloud: false,
  speechRate: 1,
  voiceURI: null,
  lessonMode: null,
  typeOutAnswers: true,
  motion: 'auto',
  theme: 'system',
  signLanguage: null,
};

const PROFILE_KEY = 'saha.profile';
/** Where settings lived before the LearnerProfile (P0–P6). */
const LEGACY_KEY = 'saha.settings';

/** Reads the profile, or, on first run after the upgrade, the old settings to migrate them. */
export const profileStorage: StateStorage = {
  getItem: (name) => localStorage.getItem(name) ?? localStorage.getItem(LEGACY_KEY),
  setItem: (name, value) => {
    localStorage.setItem(name, value);
    localStorage.removeItem(LEGACY_KEY);
  },
  removeItem: (name) => {
    localStorage.removeItem(name);
  },
};

/** Version 1 was the settings store: keep its values, add the profile fields. Version 3 added
 * lesson-specific choices; defaults fill any field an older profile lacks. */
export function migrateProfile(persisted: unknown, version: number): LearnerProfile {
  const state = typeof persisted === 'object' && persisted !== null ? persisted : {};
  const merged: LearnerProfile = { ...defaultProfile, ...state };
  // Version 1 always stored a lesson view; treat its old default as "automatic".
  if (version < 2 && merged.lessonMode === 'listen') merged.lessonMode = null;
  return merged;
}

export const useSettings = create<ProfileStore>()(
  persist(
    (set) => ({
      ...defaultProfile,
      update: (patch) => {
        set(patch);
      },
      reset: () => {
        set(({ pathways, onboarded }) => ({ ...defaultProfile, pathways, onboarded }));
      },
    }),
    {
      name: PROFILE_KEY,
      version: 3,
      storage: createJSONStorage(() => profileStorage),
      migrate: migrateProfile,
    },
  ),
);

/** The learner profile; the same store as useSettings. */
export const useProfile = useSettings;

/** Mirrors display settings onto <html> data attributes, which tokens.css reads. */
export function applySettings(settings: DisplaySettings, root: HTMLElement): void {
  root.dataset.textSize = settings.textSize;
  root.dataset.contrast = settings.contrast;
  root.dataset.spacing = settings.spacing;
  root.dataset.readingWidth = settings.readingWidth;
  root.dataset.captionSize = settings.captionSize;
  root.dataset.dyslexia = String(settings.dyslexia);
}
