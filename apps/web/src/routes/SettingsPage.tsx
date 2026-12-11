import { PageHeader } from '../components/PageHeader';
import { SettingsPanel } from '../components/SettingsPanel';

export function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" eyebrow="Accessibility">
        <p className="lede">
          These settings apply to every page and are saved on this device, even when you are
          offline.
        </p>
      </PageHeader>
      <SettingsPanel />
    </>
  );
}
