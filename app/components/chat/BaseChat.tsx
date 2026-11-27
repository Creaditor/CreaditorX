import type { Message } from 'ai';
import React, { type RefCallback } from 'react';
import { ClientOnly } from 'remix-utils/client-only';
import { Menu } from '~/components/sidebar/Menu.client';
import { Workbench } from '~/components/workbench/Workbench.client';
import { useI18n, type MessageKey } from '~/lib/i18n';
import { classNames } from '~/utils/classNames';
import { Messages } from './Messages.client';
import { SendButton } from './SendButton.client';

import styles from './BaseChat.module.scss';

interface BaseChatProps {
  textareaRef?: React.RefObject<HTMLTextAreaElement> | undefined;
  messageRef?: RefCallback<HTMLDivElement> | undefined;
  scrollRef?: RefCallback<HTMLDivElement> | undefined;
  showChat?: boolean;
  chatStarted?: boolean;
  isStreaming?: boolean;
  messages?: Message[];
  enhancingPrompt?: boolean;
  promptEnhanced?: boolean;
  input?: string;
  handleStop?: () => void;
  sendMessage?: (event: React.UIEvent, messageInput?: string) => void;
  handleInputChange?: (event: React.ChangeEvent<HTMLTextAreaElement>) => void;
  enhancePrompt?: () => void;
}

/** Starting points written the way a business owner would describe them. */
const IDEAS: Array<{ id: string; icon: string }> = [
  { id: 'business', icon: 'i-ph:storefront' },
  { id: 'booking', icon: 'i-ph:calendar-check' },
  { id: 'menu', icon: 'i-ph:fork-knife' },
  { id: 'event', icon: 'i-ph:ticket' },
  { id: 'shop', icon: 'i-ph:shopping-bag' },
  { id: 'calculator', icon: 'i-ph:calculator' },
];

const TEXTAREA_MIN_HEIGHT = 84;

export const BaseChat = React.forwardRef<HTMLDivElement, BaseChatProps>(
  (
    {
      textareaRef,
      messageRef,
      scrollRef,
      showChat = true,
      chatStarted = false,
      isStreaming = false,
      enhancingPrompt = false,
      promptEnhanced = false,
      messages,
      input = '',
      sendMessage,
      handleInputChange,
      enhancePrompt,
      handleStop,
    },
    ref,
  ) => {
    const TEXTAREA_MAX_HEIGHT = chatStarted ? 320 : 220;
    const hasInput = input.trim().length > 0;
    const { t } = useI18n();

    return (
      <div
        ref={ref}
        className={classNames(
          styles.BaseChat,
          'relative flex h-full w-full overflow-hidden bg-bolt-elements-background-depth-1',
        )}
        data-chat-visible={showChat}
      >
        <ClientOnly>{() => <Menu />}</ClientOnly>
        <div ref={scrollRef} className="flex overflow-y-auto w-full h-full">
          <div
            className={classNames(styles.Chat, 'flex flex-col flex-grow basis-0 min-w-[var(--chat-min-width)] h-full')}
          >
            {!chatStarted && (
              <div id="intro" className="mt-[14vh] max-w-3xl mx-auto px-6 text-center">
                <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-bolt-elements-textPrimary mb-3">
                  {t('home.title')}
                </h1>
                <p className="text-lg text-bolt-elements-textSecondary">{t('home.subtitle')}</p>
              </div>
            )}
            <div
              className={classNames('pt-6 px-6', {
                'h-full flex flex-col': chatStarted,
              })}
            >
              <ClientOnly>
                {() => {
                  return chatStarted ? (
                    <Messages
                      ref={messageRef}
                      className="flex flex-col w-full flex-1 max-w-chat px-2 pb-6 mx-auto z-1"
                      messages={messages}
                      isStreaming={isStreaming}
                    />
                  ) : null;
                }}
              </ClientOnly>
              <div
                className={classNames('relative w-full max-w-chat mx-auto z-prompt', {
                  'sticky bottom-0': chatStarted,
                })}
              >
                <div className="shadow-sm border border-bolt-elements-borderColor focus-within:border-bolt-elements-borderColorActive bg-bolt-elements-prompt-background backdrop-filter backdrop-blur-[8px] rounded-xl overflow-hidden transition-theme">
                  <label htmlFor="prompt" className="sr-only">
                    {chatStarted ? t('prompt.labelChat') : t('prompt.labelStart')}
                  </label>
                  <textarea
                    id="prompt"
                    ref={textareaRef}
                    className="w-full px-4 pt-4 focus:outline-none resize-none text-md text-bolt-elements-textPrimary placeholder-bolt-elements-textTertiary bg-transparent"
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        if (event.shiftKey) {
                          return;
                        }

                        event.preventDefault();

                        sendMessage?.(event);
                      }
                    }}
                    value={input}
                    onChange={(event) => {
                      handleInputChange?.(event);
                    }}
                    style={{
                      minHeight: TEXTAREA_MIN_HEIGHT,
                      maxHeight: TEXTAREA_MAX_HEIGHT,
                    }}
                    placeholder={chatStarted ? t('prompt.placeholderChat') : t('prompt.placeholderStart')}
                    translate="no"
                  />
                  <div className="flex items-center justify-between gap-2 px-3 pb-3">
                    <button
                      type="button"
                      title={t('prompt.improveHint')}
                      disabled={!hasInput || enhancingPrompt}
                      className={classNames(
                        'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-sm transition-theme disabled:opacity-40 disabled:cursor-not-allowed',
                        promptEnhanced
                          ? 'text-bolt-elements-item-contentAccent bg-bolt-elements-item-backgroundAccent'
                          : 'text-bolt-elements-textSecondary enabled:hover:text-bolt-elements-textPrimary enabled:hover:bg-bolt-elements-item-backgroundActive',
                      )}
                      onClick={() => enhancePrompt?.()}
                    >
                      {enhancingPrompt ? (
                        <>
                          <span className="i-svg-spinners:90-ring-with-bg text-base" aria-hidden="true" />
                          {t('prompt.improving')}
                        </>
                      ) : (
                        <>
                          <span className="i-bolt:stars text-base" aria-hidden="true" />
                          {promptEnhanced ? t('prompt.improved') : t('prompt.improve')}
                        </>
                      )}
                    </button>
                    <ClientOnly>
                      {() => (
                        <SendButton
                          label={chatStarted ? t('prompt.send') : t('prompt.build')}
                          stopLabel={t('prompt.stop')}
                          disabled={!hasInput}
                          isStreaming={isStreaming}
                          onClick={(event) => {
                            if (isStreaming) {
                              handleStop?.();
                              return;
                            }

                            sendMessage?.(event);
                          }}
                        />
                      )}
                    </ClientOnly>
                  </div>
                </div>
                <div className="bg-bolt-elements-background-depth-1 pb-6">{/* Ghost Element */}</div>
              </div>
            </div>
            {!chatStarted && (
              <div id="examples" className="w-full max-w-4xl mx-auto px-6 pb-12">
                <h2 className="text-sm font-medium text-bolt-elements-textSecondary mb-3">{t('home.ideasHeading')}</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {IDEAS.map((idea) => {
                    const title = t(`idea.${idea.id}.title` as MessageKey);
                    const prompt = t(`idea.${idea.id}.prompt` as MessageKey);

                    return (
                      <button
                        key={idea.id}
                        type="button"
                        title={prompt}
                        onClick={(event) => {
                          sendMessage?.(event, prompt);
                        }}
                        className="group flex flex-col items-start gap-2 p-4 text-start rounded-xl border border-bolt-elements-borderColor bg-bolt-elements-background-depth-1 hover:border-bolt-elements-borderColorActive hover:bg-bolt-elements-item-backgroundAccent transition-theme"
                      >
                        <span
                          className={classNames(idea.icon, 'text-2xl text-bolt-elements-item-contentAccent')}
                          aria-hidden="true"
                        />
                        <span className="font-medium text-bolt-elements-textPrimary">{title}</span>
                        <span className="text-sm text-bolt-elements-textSecondary line-clamp-2">{prompt}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          <ClientOnly>{() => <Workbench chatStarted={chatStarted} isStreaming={isStreaming} />}</ClientOnly>
        </div>
      </div>
    );
  },
);
