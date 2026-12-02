import { useStore } from '@nanostores/react';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { IconButton } from '~/components/ui/IconButton';
import { useI18n, type MessageKey } from '~/lib/i18n';
import { sandboxStatus, type SandboxStatus } from '~/lib/sandbox';
import { workbenchStore } from '~/lib/stores/workbench';
import { classNames } from '~/utils/classNames';
import { PortDropdown } from './PortDropdown';

type Device = 'desktop' | 'mobile';

/** Workspace problems the user has to act on: what to say and what the button does. */
const BLOCKED: Partial<
  Record<SandboxStatus, { icon: string; title: MessageKey; body: MessageKey; action: MessageKey }>
> = {
  asleep: {
    icon: 'i-ph:moon-stars',
    title: 'preview.asleepTitle',
    body: 'preview.asleepBody',
    action: 'preview.asleepAction',
  },
  busy: {
    icon: 'i-ph:hourglass-medium',
    title: 'preview.busyTitle',
    body: 'preview.busyBody',
    action: 'preview.retry',
  },
  failed: {
    icon: 'i-ph:plugs',
    title: 'preview.failedTitle',
    body: 'preview.failedBody',
    action: 'preview.retry',
  },
};

export const Preview = memo(() => {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [activePreviewIndex, setActivePreviewIndex] = useState(0);
  const [isPortDropdownOpen, setIsPortDropdownOpen] = useState(false);
  const [device, setDevice] = useState<Device>('desktop');
  const hasSelectedPreview = useRef(false);
  const previews = useStore(workbenchStore.previews);
  const artifacts = useStore(workbenchStore.artifacts);
  const status = useStore(sandboxStatus);
  const blocked = BLOCKED[status];
  const activePreview = blocked ? undefined : previews[activePreviewIndex];
  const { t } = useI18n();

  const [iframeUrl, setIframeUrl] = useState<string | undefined>();

  // something was requested but the preview is not running yet
  const isStarting = !activePreview && Object.keys(artifacts).length > 0;
  const isConnecting = status === 'connecting' || status === 'reconnecting';

  useEffect(() => {
    setIframeUrl(activePreview?.baseUrl);
  }, [activePreview]);

  const findMinPortIndex = useCallback(
    (minIndex: number, preview: { port: number }, index: number, array: { port: number }[]) => {
      return preview.port < array[minIndex].port ? index : minIndex;
    },
    [],
  );

  // when previews change, display the lowest port if user hasn't selected a preview
  useEffect(() => {
    if (previews.length > 1 && !hasSelectedPreview.current) {
      const minPortIndex = previews.reduce(findMinPortIndex, 0);

      setActivePreviewIndex(minPortIndex);
    }
  }, [previews]);

  const reloadPreview = () => {
    if (iframeRef.current) {
      iframeRef.current.src = iframeRef.current.src;
    }
  };

  return (
    <div className="w-full h-full flex flex-col">
      {isPortDropdownOpen && (
        <div className="z-iframe-overlay w-full h-full absolute" onClick={() => setIsPortDropdownOpen(false)} />
      )}
      <div className="bg-bolt-elements-background-depth-2 px-2 py-1.5 flex items-center gap-1">
        <IconButton
          icon="i-ph:arrow-clockwise"
          title={t('preview.reload')}
          disabled={!activePreview}
          onClick={reloadPreview}
        />
        <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-bolt-elements-background-depth-1" role="group">
          <DeviceButton
            icon="i-ph:desktop"
            label={t('preview.desktop')}
            active={device === 'desktop'}
            onClick={() => setDevice('desktop')}
          />
          <DeviceButton
            icon="i-ph:device-mobile"
            label={t('preview.mobile')}
            active={device === 'mobile'}
            onClick={() => setDevice('mobile')}
          />
        </div>
        <div className="flex-1" />
        {previews.length > 1 && (
          <PortDropdown
            activePreviewIndex={activePreviewIndex}
            setActivePreviewIndex={setActivePreviewIndex}
            isDropdownOpen={isPortDropdownOpen}
            setHasSelectedPreview={(value) => (hasSelectedPreview.current = value)}
            setIsDropdownOpen={setIsPortDropdownOpen}
            previews={previews}
          />
        )}
        <IconButton
          icon="i-ph:arrow-square-out"
          title={t('preview.openNewTab')}
          disabled={!iframeUrl}
          onClick={() => {
            if (iframeUrl) {
              window.open(iframeUrl, '_blank', 'noopener');
            }
          }}
        />
      </div>
      <div className="relative flex-1 flex justify-center overflow-auto border-t border-bolt-elements-borderColor bg-bolt-elements-background-depth-3">
        {activePreview && status === 'reconnecting' && (
          <div
            role="status"
            className="absolute top-3 z-1 flex items-center gap-2 px-3 py-1.5 rounded-full shadow-md text-sm bg-bolt-elements-background-depth-1 text-bolt-elements-textPrimary border border-bolt-elements-borderColor"
          >
            <span className="i-svg-spinners:90-ring-with-bg" aria-hidden="true" />
            {t('preview.reconnecting')}
          </div>
        )}
        {blocked ? (
          <div className="flex flex-col w-full h-full justify-center items-center gap-3 p-6 text-center bg-bolt-elements-background-depth-1">
            <div
              className={classNames('text-4xl text-bolt-elements-item-contentAccent', blocked.icon)}
              aria-hidden="true"
            />
            <div className="text-lg font-medium text-bolt-elements-textPrimary">{t(blocked.title)}</div>
            <p className="max-w-xs text-bolt-elements-textSecondary">{t(blocked.body)}</p>
            <button
              type="button"
              className="mt-2 px-4 py-2 rounded-lg font-medium bg-bolt-elements-button-primary-background text-bolt-elements-button-primary-text hover:bg-bolt-elements-button-primary-backgroundHover transition-theme"
              onClick={() => window.location.reload()}
            >
              {t(blocked.action)}
            </button>
          </div>
        ) : activePreview ? (
          <iframe
            ref={iframeRef}
            title={t('header.app')}
            className={classNames('border-none bg-white transition-[width] duration-200', {
              'w-full h-full': device === 'desktop',
              'w-[390px] max-w-full h-full my-4 rounded-2xl shadow-lg': device === 'mobile',
            })}
            src={iframeUrl}
          />
        ) : (
          <div className="flex flex-col w-full h-full justify-center items-center gap-3 p-6 text-center bg-bolt-elements-background-depth-1">
            <div
              className={classNames(
                'text-4xl text-bolt-elements-item-contentAccent',
                isStarting || isConnecting ? 'i-svg-spinners:90-ring-with-bg' : 'i-ph:magic-wand',
              )}
              aria-hidden="true"
            />
            <div className="text-lg font-medium text-bolt-elements-textPrimary">
              {isConnecting
                ? t(status === 'reconnecting' ? 'preview.reconnecting' : 'preview.connecting')
                : isStarting
                  ? t('preview.starting')
                  : t('preview.emptyTitle')}
            </div>
            {!isStarting && !isConnecting && (
              <p className="max-w-xs text-bolt-elements-textSecondary">{t('preview.emptyBody')}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
});

interface DeviceButtonProps {
  icon: string;
  label: string;
  active: boolean;
  onClick: VoidFunction;
}

function DeviceButton({ icon, label, active, onClick }: DeviceButtonProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={classNames('flex items-center justify-center w-8 h-7 rounded-md transition-theme', {
        'bg-bolt-elements-item-backgroundAccent text-bolt-elements-item-contentAccent': active,
        'text-bolt-elements-textSecondary hover:text-bolt-elements-textPrimary': !active,
      })}
      onClick={onClick}
    >
      <span className={classNames(icon, 'text-lg')} aria-hidden="true" />
    </button>
  );
}
