import { classNames } from '~/utils/classNames';

interface SendButtonProps {
  disabled?: boolean;
  isStreaming?: boolean;
  label: string;
  stopLabel: string;
  onClick?: (event: React.MouseEvent<HTMLButtonElement, MouseEvent>) => void;
}

/** Always visible, clearly labeled main action of the prompt box. */
export function SendButton({ disabled = false, isStreaming = false, label, stopLabel, onClick }: SendButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled && !isStreaming}
      className={classNames(
        'flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold transition-theme',
        isStreaming
          ? 'bg-bolt-elements-button-secondary-background text-bolt-elements-button-secondary-text hover:bg-bolt-elements-button-secondary-backgroundHover'
          : 'bg-bolt-elements-button-primary-background text-bolt-elements-button-primary-text hover:bg-bolt-elements-button-primary-backgroundHover disabled:opacity-40 disabled:cursor-not-allowed',
      )}
      onClick={(event) => {
        event.preventDefault();
        onClick?.(event);
      }}
    >
      {isStreaming ? (
        <>
          <span className="i-ph:stop-circle-bold text-base" aria-hidden="true" />
          {stopLabel}
        </>
      ) : (
        <>
          {label}
          <span className="i-ph:arrow-right-bold text-base rtl:-scale-x-100" aria-hidden="true" />
        </>
      )}
    </button>
  );
}
