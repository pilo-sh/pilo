import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import { CircleAlert } from 'lucide-react';
import { failureReason } from '@/platform/platform';
import { BRAND_ICONS, INK_BRANDS } from '@/components/patterns/patterns.constants';
import { useI18n } from '@/i18n/i18n';
import { OAUTH_PROVIDER_NAMES } from './cloud.constants';
import { useOAuthProviders, useStartOAuth } from './cloud.queries';
import { PlatformFailureAlert } from './PlatformFailureAlert';

// « Continue with GitHub / Google » above a sign-in or sign-up form, then « or »: only the
// providers the platform turned on, nothing at all when it names none or cannot say.
export function OAuthButtons() {
  const { t } = useI18n();
  const providers = useOAuthProviders().data ?? [];
  const start = useStartOAuth();
  if (providers.length === 0) return null;

  return (
    <div className="flex flex-col gap-4">
      {start.error && failureReason(start.error) === 'not_found' ? (
        // The provider was turned off since the list was read.
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertTitle className="line-clamp-none">{t('cloud.oauth.unavailable.title')}</AlertTitle>
          <AlertDescription>{t('cloud.oauth.unavailable.hint')}</AlertDescription>
        </Alert>
      ) : (
        <PlatformFailureAlert error={start.error} />
      )}
      <div className="flex flex-col gap-2">
        {providers.map((provider) => (
          <Button
            key={provider}
            type="button"
            variant="outline"
            className="w-full"
            disabled={start.isPending}
            onClick={() => start.mutate(provider)}
          >
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
              className={INK_BRANDS.has(provider) ? 'size-4 fill-foreground' : 'size-4'}
              style={
                INK_BRANDS.has(provider) ? undefined : { fill: `#${BRAND_ICONS[provider]?.hex}` }
              }
            >
              <path d={BRAND_ICONS[provider]?.path} />
            </svg>
            {t('cloud.oauth.continueWith', { provider: OAUTH_PROVIDER_NAMES[provider] })}
          </Button>
        ))}
      </div>
      <div className="flex items-center gap-3 text-xs text-muted-foreground" aria-hidden="true">
        <span className="h-px flex-1 bg-border" />
        {t('cloud.oauth.or')}
        <span className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}
