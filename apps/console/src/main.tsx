import { Toaster } from '@shadcnstack/react/components/sonner';
import { TooltipProvider } from '@shadcnstack/react/components/tooltip';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Console } from '@/app/Console';
import { I18nProvider } from '@/i18n/i18n';
import { handleUnauthorized } from '@/lib/api';
import { queryClient } from '@/lib/query-client.constants';
import { sessionEnded, takeSignInToken } from '@/session/session';
import './styles.css';

// A one-time sign-in link's token leaves the address before anything renders or logs it.
takeSignInToken();

// A call answering 401 while signed in: the session ended elsewhere. Without a session the
// console's shell sends to the sign-in, keeping the page to come back to.
handleUnauthorized(sessionEnded);

const root = document.getElementById('root');
if (!root) throw new Error('The page has no #root element');

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <TooltipProvider delayDuration={300}>
          <Console />
          <Toaster />
        </TooltipProvider>
      </I18nProvider>
    </QueryClientProvider>
  </StrictMode>,
);
