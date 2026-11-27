import * as Dialog from '@radix-ui/react-dialog';
import { type ChatHistoryItem } from '~/lib/persistence';

interface HistoryItemProps {
  item: ChatHistoryItem;
  href: string;
  deleteLabel: string;
  onDelete?: (event: React.UIEvent) => void;
}

export function HistoryItem({ item, href, deleteLabel, onDelete }: HistoryItemProps) {
  return (
    <div className="group flex items-center gap-1 rounded-lg text-bolt-elements-textSecondary hover:text-bolt-elements-textPrimary hover:bg-bolt-elements-background-depth-3 focus-within:bg-bolt-elements-background-depth-3 transition-theme">
      <a href={href} className="flex-1 truncate px-2 py-2">
        {item.description}
      </a>
      <Dialog.Trigger asChild>
        <button
          type="button"
          aria-label={deleteLabel}
          title={deleteLabel}
          className="i-ph:trash shrink-0 me-2 text-base opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-bolt-elements-item-contentDanger"
          onClick={(event) => onDelete?.(event)}
        />
      </Dialog.Trigger>
    </div>
  );
}
