import { Volume2, VolumeX } from 'lucide-react';
import { useSupports } from '../lib/alo/useSupports';
import { useAnnouncer } from '../stores/announcer';
import { useSettings } from '../stores/settings';

/** One switch, on every page: read aloud whatever is under the pointer (or finger). */
export function ReadOnHoverButton() {
  const on = useSupports('chapter').on('pointer-narration');
  const overrides = useSettings((s) => s.overrides);
  const update = useSettings((s) => s.update);
  const announce = useAnnouncer((s) => s.announce);
  const Icon = on ? Volume2 : VolumeX;
  return (
    <button
      type="button"
      className="button button--secondary read-on-hover"
      aria-pressed={on}
      title="Alt+Shift+P. Turn off if you use NVDA, JAWS, VoiceOver or TalkBack."
      onClick={() => {
        update({ overrides: { ...overrides, 'pointer-narration': !on } });
        announce(on ? 'Read on hover off.' : 'Read on hover on.');
      }}
    >
      <Icon size={18} aria-hidden="true" /> Read on hover
    </button>
  );
}
