import {
  format,
  isAfter,
  isThisWeek,
  isThisYear,
  isToday,
  isYesterday,
  subDays,
  type Locale as DateLocale,
} from 'date-fns';
import type { TranslateFn } from '~/lib/i18n';
import type { ChatHistoryItem } from '~/lib/persistence';

type Bin = { category: string; items: ChatHistoryItem[] };

/** Groups projects by when they were last changed ("Today", "Yesterday", "Monday", "July"…). */
export function binDates(_list: ChatHistoryItem[], t: TranslateFn, dateLocale?: DateLocale) {
  const list = _list.toSorted((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));

  const binLookup: Record<string, Bin> = {};
  const bins: Array<Bin> = [];

  list.forEach((item) => {
    const category = dateCategory(new Date(item.timestamp), t, dateLocale);

    if (!(category in binLookup)) {
      const bin = {
        category,
        items: [item],
      };

      binLookup[category] = bin;

      bins.push(bin);
    } else {
      binLookup[category].items.push(item);
    }
  });

  return bins;
}

function dateCategory(date: Date, t: TranslateFn, locale?: DateLocale) {
  if (isToday(date)) {
    return t('date.today');
  }

  if (isYesterday(date)) {
    return t('date.yesterday');
  }

  if (isThisWeek(date)) {
    // e.g., "Monday"
    return format(date, 'eeee', { locale });
  }

  const thirtyDaysAgo = subDays(new Date(), 30);

  if (isAfter(date, thirtyDaysAgo)) {
    return t('date.last30Days');
  }

  if (isThisYear(date)) {
    // e.g., "July"
    return format(date, 'MMMM', { locale });
  }

  // e.g., "July 2023"
  return format(date, 'MMMM yyyy', { locale });
}
