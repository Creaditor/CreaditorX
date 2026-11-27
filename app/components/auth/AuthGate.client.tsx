import { useStore } from '@nanostores/react';
import { useEffect, type ReactNode } from 'react';
import { startEmbedBridge } from '~/lib/auth/embed-bridge.client';
import { useI18n } from '~/lib/i18n';
import { authStore } from '~/lib/stores/auth';

/**
 * Shows the app only once the partner product (SendMsg, ...) has signed the user in.
 * There is no login form: people always arrive already signed in from their account.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const auth = useStore(authStore);
  const { t } = useI18n();

  useEffect(() => {
    startEmbedBridge();
  }, []);

  if (auth.status === 'ready') {
    return <>{children}</>;
  }

  if (auth.status === 'connecting') {
    return (
      <GateMessage icon="i-svg-spinners:90-ring-with-bg" title={t('auth.connecting.title')}>
        {t('auth.connecting.body')}
      </GateMessage>
    );
  }

  if (auth.status === 'standalone') {
    return (
      <GateMessage icon="i-ph:sign-in" title={t('auth.standalone.title')}>
        {t('auth.standalone.body')}
      </GateMessage>
    );
  }

  const errorText =
    auth.error === 'notAllowed'
      ? t('auth.error.notAllowed')
      : auth.error === 'partner'
        ? t('auth.error.partner')
        : t('auth.error.timeout');

  return (
    <GateMessage icon="i-ph:warning-circle" title={t('auth.error.title')}>
      <p>{errorText}</p>
      <button
        type="button"
        className="mt-5 px-4 py-2 rounded-lg font-medium bg-bolt-elements-button-primary-background text-bolt-elements-button-primary-text hover:bg-bolt-elements-button-primary-backgroundHover transition-theme"
        onClick={() => window.location.reload()}
      >
        {t('auth.error.retry')}
      </button>
    </GateMessage>
  );
}

function GateMessage({ icon, title, children }: { icon: string; title: string; children: ReactNode }) {
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <div className="max-w-md text-center" role="status" aria-live="polite">
        <div className={`${icon} text-4xl mx-auto mb-4 text-bolt-elements-textSecondary`} aria-hidden="true" />
        <h1 className="text-xl font-semibold text-bolt-elements-textPrimary mb-2">{title}</h1>
        <div className="text-bolt-elements-textSecondary">{children}</div>
      </div>
    </div>
  );
}
