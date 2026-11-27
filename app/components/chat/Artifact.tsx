import { useStore } from '@nanostores/react';
import { AnimatePresence, motion } from 'framer-motion';
import { computed } from 'nanostores';
import { memo, useState } from 'react';
import { createHighlighter, type BundledLanguage, type BundledTheme, type HighlighterGeneric } from 'shiki';
import { useI18n } from '~/lib/i18n';
import type { ActionState } from '~/lib/runtime/action-runner';
import { workbenchStore } from '~/lib/stores/workbench';
import { classNames } from '~/utils/classNames';
import { cubicEasingFn } from '~/utils/easings';

const highlighterOptions = {
  langs: ['shell'],
  themes: ['light-plus', 'dark-plus'],
};

const shellHighlighter: HighlighterGeneric<BundledLanguage, BundledTheme> =
  import.meta.hot?.data.shellHighlighter ?? (await createHighlighter(highlighterOptions));

if (import.meta.hot) {
  import.meta.hot.data.shellHighlighter = shellHighlighter;
}

interface ArtifactProps {
  messageId: string;
}

export const Artifact = memo(({ messageId }: ArtifactProps) => {
  // technical details (file names, commands) stay hidden unless asked for
  const [showActions, setShowActions] = useState(false);
  const { t } = useI18n();

  const artifacts = useStore(workbenchStore.artifacts);
  const artifact = artifacts[messageId];

  const actions = useStore(
    computed(artifact.runner.actions, (actions) => {
      return Object.values(actions);
    }),
  );

  const total = actions.length;
  const done = actions.filter((action) => action.status === 'complete').length;
  const failed = actions.some((action) => action.status === 'failed');
  const finished = total > 0 && done === total;

  const statusText = failed ? t('artifact.failed') : finished ? t('artifact.ready') : t('artifact.building');
  const statusIcon = failed
    ? 'i-ph:warning-circle-fill text-bolt-elements-icon-error'
    : finished
      ? 'i-ph:check-circle-fill text-bolt-elements-icon-success'
      : 'i-svg-spinners:90-ring-with-bg text-bolt-elements-loader-progress';

  return (
    <div className="artifact border border-bolt-elements-borderColor flex flex-col overflow-hidden rounded-xl w-full bg-bolt-elements-artifacts-background transition-border duration-150">
      <div className="flex items-center gap-3 px-4 py-3">
        <div className={classNames('text-2xl shrink-0', statusIcon)} aria-hidden="true" />
        <div className="flex-1 min-w-0" role="status" aria-live="polite">
          <div className="text-bolt-elements-textPrimary font-medium leading-5 text-sm line-clamp-2">
            {artifact?.title || statusText}
          </div>
          <div className="text-bolt-elements-textSecondary text-xs mt-0.5">
            {statusText}
            {total > 0 && !finished && !failed && <> · {t('artifact.progress', { done, total })}</>}
          </div>
        </div>
        <button
          type="button"
          className="shrink-0 px-3 py-1.5 rounded-lg text-sm font-medium bg-bolt-elements-button-primary-background text-bolt-elements-button-primary-text hover:bg-bolt-elements-button-primary-backgroundHover transition-theme"
          onClick={() => {
            workbenchStore.currentView.set('preview');
            workbenchStore.showWorkbench.set(true);
          }}
        >
          {t('artifact.view')}
        </button>
      </div>
      {total > 0 && (
        <div className="h-1 bg-bolt-elements-loader-background" aria-hidden="true">
          <div
            className={classNames('h-full transition-[width] duration-300', failed ? 'bg-red-500' : 'bg-accent-500')}
            style={{ width: `${Math.round((done / total) * 100)}%` }}
          />
        </div>
      )}
      {total > 0 && (
        <button
          type="button"
          className="flex items-center gap-1 px-4 py-2 text-xs text-bolt-elements-textTertiary hover:text-bolt-elements-textPrimary border-t border-bolt-elements-artifacts-borderColor transition-theme"
          aria-expanded={showActions}
          onClick={() => setShowActions(!showActions)}
        >
          <span className={showActions ? 'i-ph:caret-up' : 'i-ph:caret-down'} aria-hidden="true" />
          {showActions ? t('artifact.hideDetails') : t('artifact.showDetails')}
        </button>
      )}
      <AnimatePresence>
        {showActions && actions.length > 0 && (
          <motion.div
            className="actions"
            initial={{ height: 0 }}
            animate={{ height: 'auto' }}
            exit={{ height: '0px' }}
            transition={{ duration: 0.15 }}
          >
            <div className="bg-bolt-elements-artifacts-borderColor h-[1px]" />
            <div className="p-5 text-start bg-bolt-elements-actions-background">
              <ActionList actions={actions} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});

interface ShellCodeBlockProps {
  classsName?: string;
  code: string;
}

function ShellCodeBlock({ classsName, code }: ShellCodeBlockProps) {
  return (
    <div
      className={classNames('text-xs', classsName)}
      dangerouslySetInnerHTML={{
        __html: shellHighlighter.codeToHtml(code, {
          lang: 'shell',
          theme: 'dark-plus',
        }),
      }}
    ></div>
  );
}

interface ActionListProps {
  actions: ActionState[];
}

const actionVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0 },
};

const ActionList = memo(({ actions }: ActionListProps) => {
  const { t } = useI18n();

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
      <ul className="list-none space-y-2.5">
        {actions.map((action, index) => {
          const { status, type, content } = action;
          const isLast = index === actions.length - 1;

          return (
            <motion.li
              key={index}
              variants={actionVariants}
              initial="hidden"
              animate="visible"
              transition={{
                duration: 0.2,
                ease: cubicEasingFn,
              }}
            >
              <div className="flex items-center gap-1.5 text-sm">
                <div className={classNames('text-lg', getIconColor(action.status))}>
                  {status === 'running' ? (
                    <div className="i-svg-spinners:90-ring-with-bg"></div>
                  ) : status === 'pending' ? (
                    <div className="i-ph:circle-duotone"></div>
                  ) : status === 'complete' ? (
                    <div className="i-ph:check"></div>
                  ) : status === 'failed' || status === 'aborted' ? (
                    <div className="i-ph:x"></div>
                  ) : null}
                </div>
                {type === 'file' ? (
                  <div>
                    {t('artifact.createFile')}{' '}
                    <code
                      dir="ltr"
                      className="bg-bolt-elements-artifacts-inlineCode-background text-bolt-elements-artifacts-inlineCode-text px-1.5 py-1 rounded-md"
                    >
                      {action.filePath}
                    </code>
                  </div>
                ) : type === 'shell' ? (
                  <div className="flex items-center w-full min-h-[28px]">
                    <span className="flex-1">{t('artifact.runCommand')}</span>
                  </div>
                ) : null}
              </div>
              {type === 'shell' && (
                <ShellCodeBlock
                  classsName={classNames('mt-1', {
                    'mb-3.5': !isLast,
                  })}
                  code={content}
                />
              )}
            </motion.li>
          );
        })}
      </ul>
    </motion.div>
  );
});

function getIconColor(status: ActionState['status']) {
  switch (status) {
    case 'pending': {
      return 'text-bolt-elements-textTertiary';
    }
    case 'running': {
      return 'text-bolt-elements-loader-progress';
    }
    case 'complete': {
      return 'text-bolt-elements-icon-success';
    }
    case 'aborted': {
      return 'text-bolt-elements-textSecondary';
    }
    case 'failed': {
      return 'text-bolt-elements-icon-error';
    }
    default: {
      return undefined;
    }
  }
}
