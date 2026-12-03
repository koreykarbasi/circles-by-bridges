import { PUBLIC_TIMEZONE, WINDOWS, type TimeWindow } from "../../shared/public-hangouts";

const torontoFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: PUBLIC_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});
export function localParts(date: Date) {
  const parts = torontoFormatter.formatToParts(date);
  const get = (key: string) => Number(parts.find(p => p.type === key)!.value);
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute"), second: get("second") };
}
export function localDate(date: Date): string {
  const p = localParts(date);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}
export function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
export function addDays(date: string, count: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + count);
  return d.toISOString().slice(0, 10);
}
export function weekday(date: string): number { return new Date(`${date}T12:00:00Z`).getUTCDay(); }
export function localInstant(date: string, hour: number, minute = 0): string {
  if (!isDate(date)) throw new Error("Invalid Toronto date.");
  const [year, month, day] = date.split("-").map(Number);
  const wanted = Date.UTC(year, month - 1, day, hour, minute);
  let instant = wanted;
  for (let i = 0; i < 4; i++) {
    const p = localParts(new Date(instant));
    instant += wanted - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  }
  const p = localParts(new Date(instant));
  if (p.hour !== hour || p.minute !== minute || localDate(new Date(instant)) !== date) throw new Error("That local time does not exist.");
  return new Date(instant).toISOString();
}
export function ageOn(birthDate: string, now: Date): number {
  const today = localDate(now);
  return Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4)) - (today.slice(5) < birthDate.slice(5) ? 1 : 0);
}
export function defaultTimes(date: string, window: TimeWindow) {
  const hour = window === "morning" ? 10 : window === "afternoon" ? 14 : 19;
  return { startAt: localInstant(date, hour), endAt: localInstant(date, hour + 2) };
}
export function withinWindow(date: string, window: TimeWindow, startAt: string, endAt: string): boolean {
  const start = new Date(startAt), end = new Date(endAt);
  const w = WINDOWS.find(w => w.id === window);
  if (!w || !Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) return false;
  return start < end && startAt >= localInstant(date, w.startHour) && endAt <= localInstant(date, w.endHour);
}
export function overlaps(a: { startAt: string; endAt: string }, b: { startAt: string; endAt: string }) {
  return a.startAt < b.endAt && b.startAt < a.endAt;
}
