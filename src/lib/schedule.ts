import { PLACE } from "../data/content";

const OPEN = 8 * 60;
const CLOSE = 13 * 60;

/** Heure de Paris, représentée comme une date UTC pour calculer sans fuseau. */
function parisClock(now: Date): Date {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Paris",
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  }).formatToParts(now);
  const v = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return new Date(Date.UTC(v("year"), v("month") - 1, v("day"), v("hour"), v("minute")));
}

export interface NextMarket {
  open: boolean;
  /** « mercredi 30 décembre » */
  label: string;
  /** « dans 19 h 38 min » ou « jusqu’à 13 h » */
  delay: string;
  start: Date;
}

export function nextMarket(now = new Date()): NextMarket {
  const p = parisClock(now);
  const minutes = p.getUTCHours() * 60 + p.getUTCMinutes();
  let add = (3 - p.getUTCDay() + 7) % 7;
  if (add === 0 && minutes >= CLOSE) add = 7;
  const start = new Date(Date.UTC(p.getUTCFullYear(), p.getUTCMonth(), p.getUTCDate() + add, 8));
  const open = add === 0 && minutes >= OPEN && minutes < CLOSE;
  const label = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(start);
  let delay = "jusqu’à 13 h";
  if (!open) {
    const left = Math.max(0, Math.round((start.getTime() - p.getTime()) / 60000));
    const d = Math.floor(left / 1440);
    const h = Math.floor((left % 1440) / 60);
    const m = left % 60;
    if (d > 0) delay = `dans ${d} j ${h} h`;
    else if (h > 0) delay = `dans ${h} h ${String(m).padStart(2, "0")}`;
    else delay = `dans ${m} min`;
  }
  return { open, label, delay, start };
}

const stamp = (d: Date, h: number) =>
  `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}T${String(h).padStart(2, "0")}0000`;

const ADDRESS = `${PLACE.name}, ${PLACE.street}, ${PLACE.city}`;

export function downloadIcs() {
  const { start } = nextMarket();
  const now = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Marche du Canigou//FR",
    "CALSCALE:GREGORIAN",
    "BEGIN:VTIMEZONE",
    "TZID:Europe/Paris",
    "BEGIN:DAYLIGHT",
    "TZOFFSETFROM:+0100",
    "TZOFFSETTO:+0200",
    "TZNAME:CEST",
    "DTSTART:19700329T020000",
    "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU",
    "END:DAYLIGHT",
    "BEGIN:STANDARD",
    "TZOFFSETFROM:+0200",
    "TZOFFSETTO:+0100",
    "TZNAME:CET",
    "DTSTART:19701025T030000",
    "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU",
    "END:STANDARD",
    "END:VTIMEZONE",
    "BEGIN:VEVENT",
    "UID:marche-du-canigou-hebdo@saint-esteve",
    `DTSTAMP:${now}`,
    `DTSTART;TZID=Europe/Paris:${stamp(start, 8)}`,
    `DTEND;TZID=Europe/Paris:${stamp(start, 13)}`,
    "RRULE:FREQ=WEEKLY;BYDAY=WE",
    "SUMMARY:Marché du Canigou",
    `LOCATION:${ADDRESS.replace(/,/g, "\\,")}`,
    "DESCRIPTION:Marché de plein air\\, chaque mercredi de 8 h à 13 h.",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  save(new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" }), "marche-du-canigou.ics");
}

export function googleCalendarUrl() {
  const { start } = nextMarket();
  const q = new URLSearchParams({
    action: "TEMPLATE",
    text: "Marché du Canigou",
    dates: `${stamp(start, 8)}/${stamp(start, 13)}`,
    ctz: "Europe/Paris",
    recur: "RRULE:FREQ=WEEKLY;BYDAY=WE",
    location: ADDRESS,
    details: "Marché de plein air, chaque mercredi de 8 h à 13 h.",
  });
  return `https://calendar.google.com/calendar/render?${q}`;
}

export function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export const clock = (h: number) => {
  const m = Math.round(h * 60);
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
};
