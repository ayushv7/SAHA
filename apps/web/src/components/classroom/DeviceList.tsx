import { useId } from 'react';
import type { ConnectedDevice } from '@saha/shared';
import { formatDateTime } from '../../lib/format';

export function devicesSummary(count: number): string {
  if (count === 0) return 'No student devices connected yet.';
  return count === 1 ? '1 student device connected' : `${count} student devices connected`;
}

/** Student devices following the class right now, updated as they join and leave. */
export function DeviceList({ devices }: { devices: ConnectedDevice[] }) {
  const id = useId();
  return (
    <section aria-labelledby={`${id}-title`} className="devices">
      <h2 id={`${id}-title`}>Connected devices</h2>
      <p className="devices__count" role="status">
        {devicesSummary(devices.length)}
      </p>
      {devices.length > 0 && (
        <ul className="devices__list">
          {devices.map((device) => (
            <li key={device.id} className="devices__item">
              <span>{device.label}</span>
              <span className="record-list__meta">
                joined <time dateTime={device.joined_at}>{formatDateTime(device.joined_at)}</time>
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="field__hint">
        Devices are described by type only. SAHA does not ask for names.
      </p>
    </section>
  );
}
