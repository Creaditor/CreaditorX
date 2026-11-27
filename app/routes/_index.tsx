import { json, type MetaFunction } from '@remix-run/node';
import { ClientOnly } from 'remix-utils/client-only';
import { AuthGate } from '~/components/auth/AuthGate.client';
import { BaseChat } from '~/components/chat/BaseChat';
import { Chat } from '~/components/chat/Chat.client';
import { Header } from '~/components/header/Header';
import { DEFAULT_LOCALE, isLocale, translate } from '~/lib/i18n';

export const meta: MetaFunction = ({ matches }) => {
  // the root loader decides the language for the whole page
  const rootData = matches.find((match) => match.id === 'root')?.data as { locale?: unknown } | undefined;
  const locale = isLocale(rootData?.locale) ? rootData.locale : DEFAULT_LOCALE;

  return [
    { title: translate(locale, 'app.name') },
    { name: 'description', content: translate(locale, 'app.description') },
  ];
};

export const loader = () => json({});

export default function Index() {
  return (
    <div className="flex flex-col h-full w-full">
      <Header />
      <ClientOnly fallback={<BaseChat />}>
        {() => (
          <AuthGate>
            <Chat />
          </AuthGate>
        )}
      </ClientOnly>
    </div>
  );
}
