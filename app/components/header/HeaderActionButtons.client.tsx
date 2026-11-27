import { useStore } from '@nanostores/react';
import { useI18n } from '~/lib/i18n';
import { chatStore } from '~/lib/stores/chat';
import { workbenchStore } from '~/lib/stores/workbench';
import { classNames } from '~/utils/classNames';

/** Show or hide the conversation and the app preview. */
export function HeaderActionButtons() {
  const showWorkbench = useStore(workbenchStore.showWorkbench);
  const { showChat } = useStore(chatStore);
  const { t } = useI18n();

  // never let both panels be hidden at once
  const canHideChat = showWorkbench || !showChat;

  return (
    <div
      className="flex gap-1 p-1 rounded-lg bg-bolt-elements-background-depth-2"
      role="group"
      aria-label={t('header.panels')}
    >
      <ToggleButton
        active={showChat}
        disabled={!canHideChat}
        icon="i-ph:chat-circle-text"
        label={t('header.chat')}
        disabledHint={t('header.cannotHideChat')}
        onClick={() => {
          if (canHideChat) {
            chatStore.setKey('showChat', !showChat);
          }
        }}
      />
      <ToggleButton
        active={showWorkbench}
        icon="i-ph:browser"
        label={t('header.app')}
        onClick={() => {
          if (showWorkbench && !showChat) {
            chatStore.setKey('showChat', true);
          }

          workbenchStore.showWorkbench.set(!showWorkbench);
        }}
      />
    </div>
  );
}

interface ToggleButtonProps {
  active: boolean;
  disabled?: boolean;
  icon: string;
  label: string;

  /** explains why the button is disabled */
  disabledHint?: string;
  onClick: VoidFunction;
}

function ToggleButton({ active, disabled = false, icon, label, disabledHint, onClick }: ToggleButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={disabled}
      title={disabled ? disabledHint : undefined}
      className={classNames('flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-theme', {
        'bg-bolt-elements-background-depth-1 text-bolt-elements-textPrimary shadow-sm': active,
        'text-bolt-elements-textSecondary hover:text-bolt-elements-textPrimary': !active && !disabled,
        'opacity-50 cursor-not-allowed': disabled,
      })}
      onClick={onClick}
    >
      <span className={classNames(icon, 'text-base')} aria-hidden="true" />
      {label}
    </button>
  );
}
