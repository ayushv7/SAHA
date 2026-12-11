import { useEffect, useId, useRef } from 'react';
import { Link } from 'react-router';
import { motion } from 'motion/react';
import { X } from 'lucide-react';
import type { CaptionState } from '../../lib/captions';
import { useSupports } from '../../lib/alo/useSupports';
import { DURATION, SPRING, type MotionSetting } from '../../lib/motion';
import { useMotionLevel } from '../../lib/motion/useMotionLevel';
import { withViewTransition } from '../../lib/motion/viewTransition';
import type { PathwayId } from '../../lib/pathways';
import { useProfile } from '../../stores/settings';
import type { ThemeSetting } from '@saha/ui/theme';
import { useToasts } from '../../stores/toast';
import { useUi } from '../../stores/ui';
import { CaptionDisplay, type CaptionConfig } from '../CaptionDisplay';
import { PathwayCards } from './PathwayCards';

const PREVIEW: CaptionState = {
  connection: 'live',
  lines: [
    {
      seq: 1,
      text: 'Charge flows only when the path is closed, from one terminal of the cell to the other.',
      offset_ms: 0,
    },
    { seq: 2, text: 'So what happens to the bulb if I open the switch?', offset_ms: 4000 },
  ],
  partial: '',
  devices: [],
};

const THEME_CHOICES: { value: ThemeSetting; label: string }[] = [
  { value: 'system', label: 'Same as this device' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const MOTION_CHOICES: { value: MotionSetting; label: string }[] = [
  { value: 'auto', label: 'Automatic' },
  { value: 'full', label: 'Full' },
  { value: 'reduced', label: 'Reduced (fades only)' },
  { value: 'off', label: 'Off' },
];

/** How captions will look with the current pathways: a small, non-interactive preview. */
function MiniPreview() {
  const supports = useSupports('classroom');
  const config: CaptionConfig = {
    large: supports.on('large-captions'),
    zoom: false,
    primary: false,
    questionAlert: supports.on('question-alert'),
    chunked: supports.on('chunked-lines'),
    keyTerms: supports.on('key-terms') ? ['circuit', 'switch', 'cell', 'charge'] : null,
    oneLine: supports.on('one-line'),
  };
  return (
    <section className="mini-preview" aria-label="Preview of live captions">
      <p className="field__hint">Preview: how live captions will look for you.</p>
      <div inert className="mini-preview__frame">
        <CaptionDisplay captions={PREVIEW} announce={false} historySize={1} config={config} />
      </div>
    </section>
  );
}

/** Opened from the profile card: pathways and motion, applied straight away. */
export function ProfileSheet() {
  const id = useId();
  const open = useUi((s) => s.profileSheetOpen);
  const setOpen = useUi((s) => s.setProfileSheetOpen);
  const pathways = useProfile((s) => s.pathways);
  const motionSetting = useProfile((s) => s.motion);
  const themeSetting = useProfile((s) => s.theme);
  const update = useProfile((s) => s.update);
  const toast = useToasts((s) => s.show);
  const level = useMotionLevel();
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) {
      opener.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      el.showModal();
    }
    if (!open && el.open) el.close();
  }, [open]);

  const togglePathway = (pathway: PathwayId) => {
    const next = pathways.includes(pathway)
      ? pathways.filter((p) => p !== pathway)
      : [...pathways, pathway];
    withViewTransition(level, () => {
      update({ pathways: next, onboarded: true });
    });
    toast(next.length ? 'Pathways updated.' : 'All pathways off.');
  };

  return (
    <dialog
      ref={dialog}
      className="sheet"
      aria-labelledby={`${id}-title`}
      onClose={() => {
        setOpen(false);
        // Back to whatever opened the sheet (the profile card or a "Change pathways" link).
        opener.current?.focus();
      }}
    >
      {open && (
        <motion.div
          className="sheet__panel"
          initial={{ x: '100%', opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          transition={{ x: SPRING, opacity: { duration: DURATION.sm / 1000 } }}
        >
          <div className="sheet__header">
            <h2 id={`${id}-title`}>Your profile</h2>
            <button
              type="button"
              className="icon-button"
              aria-label="Close"
              onClick={() => {
                setOpen(false);
              }}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <p className="field__hint">
            Choose any pathways that help. Changes apply straight away and stay on this device.
          </p>
          <PathwayCards value={pathways} onToggle={togglePathway} />
          <MiniPreview />
          <fieldset className="field">
            <legend>Theme</legend>
            <div className="choice-list">
              {THEME_CHOICES.map((choice) => (
                <label key={choice.value}>
                  <input
                    type="radio"
                    name={`${id}-theme`}
                    checked={themeSetting === choice.value}
                    onChange={() => {
                      withViewTransition(level, () => {
                        update({ theme: choice.value });
                      });
                    }}
                  />
                  {choice.label}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="field">
            <legend>Motion</legend>
            <div className="choice-list">
              {MOTION_CHOICES.map((choice) => (
                <label key={choice.value}>
                  <input
                    type="radio"
                    name={`${id}-motion`}
                    checked={motionSetting === choice.value}
                    onChange={() => {
                      withViewTransition(level, () => {
                        update({ motion: choice.value });
                      });
                    }}
                  />
                  {choice.label}
                </label>
              ))}
            </div>
            <p className="field__hint">
              Automatic turns motion off when your device asks for less motion or the Focus &
              sensory pathway is on.
            </p>
          </fieldset>
          <p>
            <Link
              to="/profile"
              onClick={() => {
                setOpen(false);
              }}
            >
              All settings: text size, contrast, read aloud
            </Link>
          </p>
        </motion.div>
      )}
    </dialog>
  );
}
