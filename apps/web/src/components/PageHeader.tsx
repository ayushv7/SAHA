import { useEffect, type ReactNode } from 'react';

interface PageHeaderProps {
  /** Plain text: used for the document title and, unless `heading` is given, the h1. */
  title: string;
  /** Richer h1 content with the same words as `title`. */
  heading?: ReactNode;
  eyebrow?: string;
  children?: ReactNode;
}

/** Page <h1>; also sets the document title. The shell moves focus here after navigation. */
export function PageHeader({ title, heading, eyebrow, children }: PageHeaderProps) {
  useEffect(() => {
    document.title = `${title} · SAHA`;
  }, [title]);

  return (
    <header className="page-header">
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      <h1 tabIndex={-1}>{heading ?? title}</h1>
      {children}
    </header>
  );
}
