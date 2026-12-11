import { useId } from 'react';
import { useSettings, type LessonMode } from '../../stores/settings';
import { useAnnouncer } from '../../stores/announcer';

const MODES: { value: LessonMode; label: string; announcement: string }[] = [
  {
    value: 'listen',
    label: 'Listen',
    announcement: 'Listen view. Chapter text first, with read-aloud controls.',
  },
  {
    value: 'captions',
    label: 'Captions and transcripts',
    announcement: 'Captions view. Class transcripts first, in large text.',
  },
];

export function ModeSwitch() {
  const id = useId();
  const mode = useSettings((s) => s.lessonMode);
  const update = useSettings((s) => s.update);
  const announce = useAnnouncer((s) => s.announce);
  return (
    <fieldset className="mode-switch">
      <legend>Lesson view</legend>
      <div className="choice-list">
        {MODES.map((m) => (
          <label key={m.value}>
            <input
              type="radio"
              name={id}
              value={m.value}
              checked={mode === m.value}
              onChange={() => {
                update({ lessonMode: m.value });
                announce(m.announcement);
              }}
            />
            {m.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
