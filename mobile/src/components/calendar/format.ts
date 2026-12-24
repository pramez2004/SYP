import type { Language, Translations } from '../../context/LanguageContext';
import type { FestivalSummary } from '../../types/api';
import {
  AD_MONTH_SHORT_EN, BsGridCell, BsMonthGrid, daysUntil,
  getBsMonthName, getWeekdayName, toNepaliDigits,
} from '../../utils/bsCalendar';

export function calendarCopy(language: Language, t: Translations, filtered = false) {
  const c = t.calendar;
  const ne = language === 'ne';
  const number = (value: number) => ne ? toNepaliDigits(value) : String(value);
  const month = (m: number) => getBsMonthName(m, language);
  const weekday = (day: BsGridCell) => getWeekdayName(day.weekday, language);
  const gregorian = (m: number) => ne ? t.festivals.months[m - 1] : AD_MONTH_SHORT_EN[m - 1];
  const bs = (day: BsGridCell) => number(day.bsDay) + ' ' + month(day.bsMonth);
  const ad = (day: BsGridCell) => day.adDay + ' ' + gregorian(day.adMonth);
  const count = (n: number) => n === 1 ? c.one : c.many.replace('{count}', number(n));
  const title = (grid: BsMonthGrid) => month(grid.bsMonth) + ' ' + number(grid.bsYear);
  function span(grid: BsMonthGrid) {
    const first = grid.spanningAdMonths[0];
    const last = grid.spanningAdMonths[grid.spanningAdMonths.length - 1];
    const end = gregorian(last.month) + ' ' + last.year;
    if (first === last) return end;
    return gregorian(first.month) + (first.year === last.year ? '' : ' ' + first.year) + ' – ' + end;
  }
  function relative(iso: string, today: string) {
    const days = daysUntil(iso, today);
    if (Math.abs(days) > 14) return null;
    if (!days) return t.festivals.jumpToday;
    if (days === 1) return t.festivals.tomorrowBadge;
    if (days === -1) return c.yesterday;
    return (days > 0 ? c.inDays : c.ago).replace('{count}', number(Math.abs(days)));
  }
  function spoken(day: BsGridCell, listed?: number) {
    return [
      day.isToday && t.festivals.jumpToday, weekday(day),
      [bs(day), number(day.bsYear), c.spokenBs].join(' '),
      [day.adDay, t.festivals.months[day.adMonth - 1], day.adYear, c.spokenAd].join(' '),
      listed === undefined ? undefined : listed ? count(listed) : filtered ? c.filtered : c.empty,
    ].filter(Boolean).join(', ');
  }
  const name = (item: FestivalSummary) => ne ? item.name_ne : item.name_en;
  return { c, t, ne, number, month, weekday, bs, ad, count, title, span, relative, spoken, name };
}
export type Copy = ReturnType<typeof calendarCopy>;

export function normalizeSearch(text: string) {
  return text.normalize('NFC').toLowerCase().trim().replace(/[०-९]/g, d => String(d.charCodeAt(0) - 2406));
}
