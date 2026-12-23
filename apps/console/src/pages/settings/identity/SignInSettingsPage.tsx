import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { Page } from '@/components/patterns/Page';
import { QueryState } from '@/components/patterns/QueryState';
import { routePath } from '@/app/routes';
import { useI18n } from '@/i18n/i18n';
import { useCan } from '@/lib/roles';
import { useIdentitySettings, useOAuthProviders } from './identity.queries';
import { OidcProviders } from './OidcProviders';
import { PasswordResetCard } from './PasswordResetCard';
import { ProviderSheet } from './ProviderSheet';
import { SessionLifetimesCard } from './SessionLifetimesCard';
import { SignInMethods } from './SignInMethods';
import { SignUpAccessCard } from './SignUpAccessCard';

// How people create an account and sign in to the product: the sign-in methods first, then the
// access new accounts get, the password reset page and how long sessions last. `sheet` opens a
// provider's sheet over them: a new one (`?type=` names its service) or the stored one of the
// address.
export function SignInSettingsPage({ sheet }: { sheet?: 'new' | 'edit' }) {
  const { t } = useI18n();
  const editable = useCan('write');
  const navigate = useNavigate();
  const { provider } = useParams();
  const [search] = useSearchParams();
  const settings = useIdentitySettings();
  const providers = useOAuthProviders();
  const home = routePath('signInSettings');

  if (sheet && !editable) return <Navigate to={home} replace />;
  const stored =
    sheet === 'edit' ? providers.data?.find((one) => one.provider === provider) : undefined;
  if (sheet === 'edit' && providers.data && !stored) return <Navigate to={home} replace />;

  const close = () => void navigate(home);

  return (
    <Page width="narrow" title={t('identity.title')} description={t('identity.lead')}>
      <div className="flex flex-col gap-10">
        <QueryState query={providers}>
          {(items) => (
            <>
              <SignInMethods providers={items} editable={editable} />
              <OidcProviders providers={items} editable={editable} />
              {sheet === 'new' && (
                <ProviderSheet providers={items} initialType={search.get('type')} onClose={close} />
              )}
              {stored && (
                <ProviderSheet
                  key={stored.provider}
                  providers={items}
                  stored={stored}
                  onClose={close}
                />
              )}
            </>
          )}
        </QueryState>
        <QueryState query={settings}>
          {(data) => (
            <div className="flex flex-col gap-4">
              <SignUpAccessCard settings={data} editable={editable} />
              <PasswordResetCard settings={data} editable={editable} />
              <SessionLifetimesCard settings={data} editable={editable} />
            </div>
          )}
        </QueryState>
      </div>
    </Page>
  );
}
