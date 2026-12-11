import type { ReactNode } from 'react';
import { errorMessage } from '../lib/api';

export function Loading({ label }: { label: string }) {
  return (
    <div className="status status--loading" role="status">
      <p>{label}</p>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="status">
      <p className="status__title">{title}</p>
      {children}
    </div>
  );
}

export function ErrorState({
  title,
  error,
  onRetry,
}: {
  title: string;
  error: unknown;
  onRetry?: () => void;
}) {
  return (
    <div className="status status--error" role="alert">
      <p className="status__title">{title}</p>
      <p>{errorMessage(error)}</p>
      {onRetry && (
        <button type="button" className="button button--secondary" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="status status--success" role="status">
      <p className="status__title">{title}</p>
      {children}
    </div>
  );
}
