import { useStore } from '@nanostores/react';
import { useState } from 'react';
import { ClientOnly } from 'remix-utils/client-only';
import { useI18n } from '~/lib/i18n';
import { ChatDescription } from '~/lib/persistence/ChatDescription.client';
import { authStore } from '~/lib/stores/auth';
import { chatStore } from '~/lib/stores/chat';
import { menuOpenStore } from '~/lib/stores/menu';
import { themeStore } from '~/lib/stores/theme';
import { classNames } from '~/utils/classNames';
import { HeaderActionButtons } from './HeaderActionButtons.client';

export function Header() {
  const chat = useStore(chatStore);
  const { status, brand } = useStore(authStore);
  const theme = useStore(themeStore);
  const { t, localizeHref } = useI18n();

  // a partner product can show its own logo here (see docs/EMBEDDING.md); ours is the fallback
  const [brokenLogo, setBrokenLogo] = useState<string>();
  const wantedLogo = brand && ((theme === 'dark' && brand.logoDark) || brand.logo);
  const brandLogo = wantedLogo !== brokenLogo ? wantedLogo : undefined;

  // a partner whose page already carries its own logo can ask for none here
  const logoHidden = !!brand?.hidden;

  return (
    <header
      className={classNames(
        'flex items-center gap-3 bg-bolt-elements-background-depth-1 px-4 border-b h-[var(--header-height)]',
        {
          'border-transparent': !chat.started,
          'border-bolt-elements-borderColor': chat.started,
        },
      )}
    >
      {/* projects belong to a signed-in user, so the button waits for sign-in */}
      {status === 'ready' && (
        <button
          type="button"
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-sm font-medium text-bolt-elements-textSecondary hover:text-bolt-elements-textPrimary hover:bg-bolt-elements-item-backgroundActive transition-theme z-logo"
          onClick={() => menuOpenStore.set(!menuOpenStore.get())}
        >
          <span className="i-ph:folders text-lg" aria-hidden="true" />
          <span className="hidden sm:inline">{t('header.projects')}</span>
        </button>
      )}
      <a
        href={localizeHref('/')}
        className={classNames('items-center gap-2 z-logo shrink-0', logoHidden ? 'hidden' : 'flex', {
          // until the partner page has answered we do not know whose logo to show
          invisible: status === 'connecting',
        })}
        aria-label={t('header.home')}
      >
        {brandLogo ? (
          <img
            src={brandLogo}
            alt={brand?.name ?? ''}
            className="h-8 w-auto max-w-44 object-contain"
            referrerPolicy="no-referrer"
            onError={() => setBrokenLogo(brandLogo)}
          />
        ) : (
          <>
            <img src="/logo.svg" alt="" width={28} height={28} />
            <span className="text-lg font-semibold tracking-tight text-bolt-elements-textPrimary" dir="ltr">
              Creaditor<span className="text-accent-600">X</span>
            </span>
          </>
        )}
      </a>
      <span className="flex-1 truncate text-center text-bolt-elements-textSecondary">
        <ClientOnly>{() => <ChatDescription />}</ClientOnly>
      </span>
      {chat.started && <ClientOnly>{() => <HeaderActionButtons />}</ClientOnly>}
    </header>
  );
}
