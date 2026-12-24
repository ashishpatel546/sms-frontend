import dayjs from 'dayjs';
import timezone from 'dayjs/plugin/timezone';
import utc from 'dayjs/plugin/utc';

dayjs.extend(utc);
dayjs.extend(timezone);

/**
 * The timezone attendance is kept in. Every school runs on IST today, and the
 * backend decides the attendance day in IST, so the pages must show and accept
 * IST too, whatever timezone the phone or computer is set to.
 */
export const SCHOOL_TIMEZONE = 'Asia/Kolkata';

/** A stored instant, read on the school's clock. */
export function schoolTime(iso: string | Date): dayjs.Dayjs {
  const d = dayjs(iso);
  return d.isValid() ? d.tz(SCHOOL_TIMEZONE) : d;
}

/** The instant when the school's clock shows `date` (YYYY-MM-DD) `time` (HH:mm). */
export function schoolWallTime(date: string, time: string): dayjs.Dayjs {
  const text = `${date}T${time}`;
  const d = dayjs(text);
  return d.isValid() ? dayjs.tz(text, SCHOOL_TIMEZONE) : d;
}
