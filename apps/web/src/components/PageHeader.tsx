import { useEffect, type ReactNode } from 'react';

interface PageHeaderProps {
  title: string;
  eyebrow?: string;
  children?: ReactNode;
}

/** Page <h1>; also sets the document title. The shell moves focus here after navigation. */
export function PageHeader({ title, eyebrow, children }: PageHeaderProps) {
  useEffect(() => {
    document.title = `${title} · SAHA`;
  }, [title]);

  return (
    <header className="page-header">
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      <h1 tabIndex={-1}>{title}</h1>
      {children}
    </header>
  );
}
