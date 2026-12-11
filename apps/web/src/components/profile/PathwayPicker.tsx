import { useId } from 'react';
import { PATHWAYS, type PathwayId } from '../../lib/pathways';

interface PathwayPickerProps {
  value: PathwayId[];
  onChange: (value: PathwayId[]) => void;
  legend: string;
}

/** Multi-select of the five pathways, each labelled by need with the disability underneath. */
export function PathwayPicker({ value, onChange, legend }: PathwayPickerProps) {
  const id = useId();
  return (
    <fieldset className="pathway-picker" aria-describedby={`${id}-hint`}>
      <legend>{legend}</legend>
      <p className="field__hint" id={`${id}-hint`}>
        Pick any that help, or none. You can change them any time in Profile. This is not a
        diagnosis, and your choice stays on this device.
      </p>
      <div className="pathway-picker__options">
        {PATHWAYS.map((p) => (
          <label key={p.id} className="pathway-option">
            <input
              type="checkbox"
              checked={value.includes(p.id)}
              onChange={(e) => {
                onChange(e.target.checked ? [...value, p.id] : value.filter((v) => v !== p.id));
              }}
            />
            <span className="pathway-option__label">{p.label}</span>
            <span className="pathway-option__condition">{p.condition}</span>
            <span className="pathway-option__summary">{p.summary}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
