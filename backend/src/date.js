const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DMY_DATE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
const ISO_DATETIME =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|([+-])(\d{2}):(\d{2}))$/;

function validParts(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function normalizeDate(value) {
  if (typeof value !== "string") return null;
  const iso = value.match(ISO_DATE);
  if (iso) {
    const [, year, month, day] = iso;
    return validParts(Number(year), Number(month), Number(day)) ? value : null;
  }
  const dmy = value.match(DMY_DATE);
  if (!dmy) return null;
  const [, day, month, year] = dmy;
  const parts = [Number(year), Number(month), Number(day)];
  if (!validParts(...parts)) return null;
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

export function parseDateTime(value) {
  if (typeof value !== "string") return null;
  const match = value.match(ISO_DATETIME);
  if (!match) return null;
  const [
    ,
    year,
    month,
    day,
    hour,
    minute,
    second = "0",
    ,
    zone,
    ,
    offsetHour,
    offsetMinute,
  ] = match;
  if (
    !validParts(Number(year), Number(month), Number(day)) ||
    Number(hour) > 23 ||
    Number(minute) > 59 ||
    Number(second) > 59 ||
    (zone !== "Z" &&
      (Number(offsetHour) > 14 ||
        Number(offsetMinute) > 59 ||
        (Number(offsetHour) === 14 && Number(offsetMinute) !== 0)))
  )
    return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

export function toDateKey(timestamp) {
  return new Date(timestamp).toISOString().slice(0, 10);
}
