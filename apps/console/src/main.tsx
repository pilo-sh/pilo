import { Toaster } from '@shadcnstack/react/components/sonner';
import { TooltipProvider } from '@shadcnstack/react/components/tooltip';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { router } from '@/app/router';
import { routePath } from '@/app/routes';
import { I18nProvider } from '@/i18n/i18n';
import { handleUnauthorized } from '@/lib/api';
import { queryClient } from '@/lib/query-client.constants';
import { sessionEnded } from '@/session/session';
import './styles.css';

// A call answering 401 while signed in: the session ended elsewhere, back to the sign-in.
handleUnauthorized(() => {
  sessionEnded();
  void router.navigate(routePath('signIn'), { replace: true });
});

const root = document.getElementById('root');
if (!root) throw new Error('The page has no #root element');

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <TooltipProvider delayDuration={300}>
          <RouterProvider router={router} />
          <Toaster />
        </TooltipProvider>
      </I18nProvider>
    </QueryClientProvider>
  </StrictMode>,
);
