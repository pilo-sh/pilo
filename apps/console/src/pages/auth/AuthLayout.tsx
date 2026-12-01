import { Box } from 'lucide-react';
import type { ReactNode } from 'react';
import { useI18n } from '@/i18n/i18n';

// The pages without a session: the console's name, then one card in the middle.
export function AuthLayout({
  title,
  lead,
  children,
}: {
  title: string;
  lead: string;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <main className="flex min-h-dvh flex-col bg-canvas">
      <header className="flex items-center gap-2 px-4 py-6 sm:px-8">
        <span className="flex size-6 items-center justify-center rounded-control bg-primary text-primary-foreground">
          <Box className="size-3.5" aria-hidden="true" />
        </span>
        <span className="text-sm font-semibold">{t('shell.name')}</span>
      </header>
      <div className="flex flex-1 items-center justify-center px-4 pb-24">
        <section className="flex w-full max-w-sm flex-col gap-6" aria-labelledby="auth-title">
          <div className="flex flex-col gap-1.5 text-center">
            <h1 id="auth-title" className="text-xl font-semibold tracking-tight">
              {title}
            </h1>
            <p className="text-sm text-muted-foreground">{lead}</p>
          </div>
          {children}
        </section>
      </div>
    </main>
  );
}
