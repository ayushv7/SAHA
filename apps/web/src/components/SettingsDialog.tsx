import { useId, useRef } from 'react';
import { SettingsPanel } from './SettingsPanel';

/**
 * Header button that opens the settings in a modal <dialog>. The native dialog keeps focus
 * inside and closes on Escape; we return focus to the button ourselves for older browsers.
 */
export function SettingsDialog() {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button
        ref={opener}
        type="button"
        className="button button--secondary button--compact"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        Settings
      </button>
      <dialog
        ref={dialog}
        className="settings-dialog"
        aria-labelledby={`${id}-title`}
        onClose={() => opener.current?.focus()}
      >
        <div className="settings-dialog__header">
          <h2 id={`${id}-title`}>Settings</h2>
          <button
            type="button"
            className="button button--secondary button--compact"
            onClick={() => dialog.current?.close()}
          >
            Close
          </button>
        </div>
        <p className="field__hint">Changes apply straight away and are saved on this device.</p>
        <SettingsPanel headingLevel={3} />
      </dialog>
    </>
  );
}
