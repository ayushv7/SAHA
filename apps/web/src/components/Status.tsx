import { useEffect, useRef, type ReactNode } from 'react';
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

export function Notice({
  title,
  children,
  focusOnMount = false,
}: {
  title: string;
  children?: ReactNode;
  /** Take focus when shown, e.g. when it replaces the control the user just pressed. */
  focusOnMount?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focusOnMount) ref.current?.focus();
  }, [focusOnMount]);
  return (
    <div className="status status--success" role="status" ref={ref} tabIndex={-1}>
      <p className="status__title">{title}</p>
      {children}
    </div>
  );
}
