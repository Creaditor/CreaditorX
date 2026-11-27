import { useStore } from '@nanostores/react';
import { ClientOnly } from 'remix-utils/client-only';
import { useI18n } from '~/lib/i18n';
import { ChatDescription } from '~/lib/persistence/ChatDescription.client';
import { authStore } from '~/lib/stores/auth';
import { chatStore } from '~/lib/stores/chat';
import { menuOpenStore } from '~/lib/stores/menu';
import { classNames } from '~/utils/classNames';
import { HeaderActionButtons } from './HeaderActionButtons.client';

export function Header() {
  const chat = useStore(chatStore);
  const { status } = useStore(authStore);
  const { t, localizeHref } = useI18n();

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
      <a href={localizeHref('/')} className="flex items-center gap-2 z-logo shrink-0" aria-label={t('header.home')}>
        <img src="/logo.svg" alt="" width={28} height={28} />
        <span className="text-lg font-semibold tracking-tight text-bolt-elements-textPrimary" dir="ltr">
          Creaditor<span className="text-accent-600">X</span>
        </span>
      </a>
      <span className="flex-1 truncate text-center text-bolt-elements-textSecondary">
        <ClientOnly>{() => <ChatDescription />}</ClientOnly>
      </span>
      {chat.started && <ClientOnly>{() => <HeaderActionButtons />}</ClientOnly>}
    </header>
  );
}
