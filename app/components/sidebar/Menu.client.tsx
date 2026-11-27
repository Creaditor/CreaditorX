import { useStore } from '@nanostores/react';
import { he as hebrewDates } from 'date-fns/locale';
import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { Dialog, DialogButton, DialogDescription, DialogRoot, DialogTitle } from '~/components/ui/Dialog';
import { ThemeSwitch } from '~/components/ui/ThemeSwitch';
import { useI18n } from '~/lib/i18n';
import { chatId, deleteProject, listProjects, type ChatHistoryItem } from '~/lib/persistence';
import { menuOpenStore } from '~/lib/stores/menu';
import { cubicEasingFn } from '~/utils/easings';
import { logger } from '~/utils/logger';
import { HistoryItem } from './HistoryItem';
import { binDates } from './date-binning';

type DialogContent = { type: 'delete'; item: ChatHistoryItem } | null;

/** "My projects" side panel. Opens from the header button. */
export function Menu() {
  const menuRef = useRef<HTMLDivElement>(null);
  const [list, setList] = useState<ChatHistoryItem[]>([]);
  const open = useStore(menuOpenStore);
  const [dialogContent, setDialogContent] = useState<DialogContent>(null);
  const { t, dir, locale, localizeHref } = useI18n();

  const close = useCallback(() => menuOpenStore.set(false), []);

  const loadEntries = useCallback(() => {
    listProjects()
      // projects get their name from the first build; skip ones that never got that far
      .then((list) => list.filter((item) => item.description))
      .then(setList)
      .catch((error) => {
        logger.error(error);
        toast.error(t('menu.loadFailed'));
      });
  }, [t]);

  const deleteItem = useCallback(
    (event: React.UIEvent, item: ChatHistoryItem) => {
      event.preventDefault();

      deleteProject(item.id)
        .then(() => {
          loadEntries();

          if (chatId.get() === item.id) {
            // hard page navigation to clear the stores
            window.location.href = localizeHref('/');
          }
        })
        .catch((error) => {
          toast.error(t('menu.deleteFailed'));
          logger.error(error);
        });
    },
    [t, localizeHref, loadEntries],
  );

  const closeDialog = () => {
    setDialogContent(null);
  };

  useEffect(() => {
    if (open) {
      loadEntries();
    }
  }, [open]);

  // close on Escape
  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && dialogContent === null) {
        close();
      }
    };

    window.addEventListener('keydown', onKeyDown);

    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, dialogContent]);

  // slide in from the start side: left in English, right in Hebrew
  const offset = dir === 'rtl' ? 40 : -40;

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className="fixed inset-0 z-sidebar bg-black/20"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={close}
            aria-hidden="true"
          />
          <motion.nav
            ref={menuRef}
            aria-label={t('menu.title')}
            initial={{ opacity: 0, x: offset }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: offset }}
            transition={{ duration: 0.2, ease: cubicEasingFn }}
            className="flex flex-col fixed top-0 start-0 w-[340px] max-w-[90vw] h-full bg-bolt-elements-background-depth-2 border-e border-bolt-elements-borderColor z-sidebar shadow-xl text-sm"
          >
            <div className="flex items-center justify-between h-[var(--header-height)] px-4">
              <h2 className="text-base font-semibold text-bolt-elements-textPrimary">{t('menu.title')}</h2>
              <button
                type="button"
                className="i-ph:x text-xl text-bolt-elements-textSecondary hover:text-bolt-elements-textPrimary"
                aria-label={t('menu.close')}
                onClick={close}
              />
            </div>
            <div className="px-4 pb-3">
              <a
                href={localizeHref('/')}
                className="flex gap-2 items-center justify-center bg-bolt-elements-button-primary-background text-bolt-elements-button-primary-text hover:bg-bolt-elements-button-primary-backgroundHover font-medium rounded-lg p-2.5 transition-theme"
              >
                <span className="i-ph:plus-bold" aria-hidden="true" />
                {t('menu.newProject')}
              </a>
            </div>
            <div className="flex-1 overflow-auto px-3 pb-5">
              {list.length === 0 && <div className="px-2 py-4 text-bolt-elements-textTertiary">{t('menu.empty')}</div>}
              <DialogRoot open={dialogContent !== null}>
                {binDates(list, t, locale === 'he' ? hebrewDates : undefined).map(({ category, items }) => (
                  <div key={category} className="mt-4 first:mt-0 space-y-1">
                    <div className="text-bolt-elements-textTertiary sticky top-0 z-1 bg-bolt-elements-background-depth-2 px-2 pt-2 pb-1">
                      {category}
                    </div>
                    {items.map((item) => (
                      <HistoryItem
                        key={item.id}
                        item={item}
                        href={localizeHref(`/chat/${item.urlId ?? item.id}`)}
                        deleteLabel={t('menu.deleteLabel')}
                        onDelete={() => setDialogContent({ type: 'delete', item })}
                      />
                    ))}
                  </div>
                ))}
                <Dialog onBackdrop={closeDialog} onClose={closeDialog}>
                  {dialogContent?.type === 'delete' && (
                    <>
                      <DialogTitle>{t('menu.deleteTitle')}</DialogTitle>
                      <DialogDescription asChild>
                        <div>
                          <p>{t('menu.deleteBody', { name: `“${dialogContent.item.description}”` })}</p>
                        </div>
                      </DialogDescription>
                      <div className="px-5 pb-4 bg-bolt-elements-background-depth-2 flex gap-2 justify-end">
                        <DialogButton type="secondary" onClick={closeDialog}>
                          {t('menu.cancel')}
                        </DialogButton>
                        <DialogButton
                          type="danger"
                          onClick={(event) => {
                            deleteItem(event, dialogContent.item);
                            closeDialog();
                          }}
                        >
                          {t('menu.delete')}
                        </DialogButton>
                      </div>
                    </>
                  )}
                </Dialog>
              </DialogRoot>
            </div>
            <div className="flex items-center border-t border-bolt-elements-borderColor p-4">
              <ThemeSwitch className="ms-auto" />
            </div>
          </motion.nav>
        </>
      )}
    </AnimatePresence>
  );
}
