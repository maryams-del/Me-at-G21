/**
 * bake^m deliveries: delivery times, map links and the order the driver should go in.
 * Pure functions (no database), so they are easy to test.
 */
import { DateTime } from "luxon";
import { metersBetween } from "./bakem-web";

export type LatLng = [number, number];
export const WINDOW_MIN = 30;

/* ───────────── Delivery time ───────────── */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * The start of the delivery window from what the customer picked on the website:
 * "Today, 8 pm", "Tomorrow, 11 am", "Thu 18 Dec, 8 pm" (relative to when they ordered).
 */
export function parseDue(due: string | null | undefined, orderedAt: Date, tz: string): Date | null {
  if (!due) return null;
  // "8 pm", or a window "8–8:30 pm" (its start)
  // "8 pm", "8–8:30 pm" or "between 8 and 8:30 pm" (the window's start)
  const m = due.trim().match(/^(.*?),\s*(?:between\s+)?(\d{1,2})(?::(\d{2}))?\s*(?:(?:[–-]|and)\s*\d{1,2}(?::\d{2})?\s*)?(am|pm)$/i);
  if (!m) return null;
  let h = Number(m[2]) % 12;
  if (m[4].toLowerCase() === "pm") h += 12;
  const min = Number(m[3] ?? 0);
  const base = DateTime.fromJSDate(orderedAt).setZone(tz).startOf("day");
  const day = m[1].trim().toLowerCase();
  let d: DateTime | null = null;
  if (day === "today" || day === "tonight") d = base;
  else if (day === "tomorrow") d = base.plus({ days: 1 });
  else {
    const dm = day.match(/(\d{1,2})\s+([a-z]{3})/);
    if (dm && MONTHS.includes(dm[2])) {
      d = base.set({ month: MONTHS.indexOf(dm[2]) + 1, day: Number(dm[1]) });
      if (d < base.minus({ days: 1 })) d = d.plus({ years: 1 }); // "2 Jan" ordered in December
    }
  }
  return d && d.isValid ? d.set({ hour: h, minute: min }).toJSDate() : null;
}

/** "8:00–8:30 pm" */
export function windowLabel(start: Date, tz: string): string {
  const a = DateTime.fromJSDate(start).setZone(tz), b = a.plus({ minutes: WINDOW_MIN });
  const t = (x: DateTime) => x.toFormat("h:mm");
  const ap = (x: DateTime) => (x.hour < 12 ? "am" : "pm");
  return ap(a) === ap(b) ? `${t(a)}–${t(b)} ${ap(b)}` : `${t(a)} ${ap(a)}–${t(b)} ${ap(b)}`;
}

/* ───────────── Map links ───────────── */

/** Coordinates from a Google Maps / Apple Maps link, or plain "lat, lng". */
export function coordsFromText(text: string | null | undefined): LatLng | null {
  if (!text) return null;
  const t = decodeURIComponent(text);
  const pats = [
    /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/,
    /[?&](?:q|query|ll|daddr|destination|center|sll)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    /@(-?\d+\.\d+),\s*(-?\d+\.\d+)/,
    /\/(?:search|place|dir)\/(?:[^/]*\/)?(-?\d+\.\d+),\s*\+?(-?\d+\.\d+)/,
    /^\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/,
  ];
  for (const re of pats) {
    const m = t.match(re);
    if (m) {
      const lat = Number(m[1]), lng = Number(m[2]);
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return [lat, lng];
    }
  }
  return null;
}

/* ───────────── Route ───────────── */

export type Stop = { id: string; at: LatLng | null; dueAt: Date | null };

const SPEED_M_PER_MIN = 500; // ≈ 30 km/h through town
const ROAD_FACTOR = 1.35;    // roads aren't straight lines
const HANDOVER_MIN = 4;      // parking + handing over
export const driveMinutes = (a: LatLng, b: LatLng) => (metersBetween(a, b) * ROAD_FACTOR) / SPEED_M_PER_MIN;

/** Simulate going through `seq` from `start` at `now`: minutes late in total (after each window ends), and minutes driven. */
function cost(seq: Stop[], start: LatLng, now: Date) {
  let t = now.getTime() / 60000, pos = start, late = 0, drive = 0;
  for (const s of seq) {
    if (!s.at) continue;
    const d = driveMinutes(pos, s.at);
    drive += d; t += d;
    if (s.dueAt) {
      const open = s.dueAt.getTime() / 60000, close = open + WINDOW_MIN;
      if (t < open) t = open;            // early: wait for the window
      if (t > close) late += t - close;  // late: count it
    }
    t += HANDOVER_MIN; pos = s.at;
  }
  return { late, drive };
}
const better = (a: { late: number; drive: number }, b: { late: number; drive: number }) =>
  a.late < b.late - 0.5 || (Math.abs(a.late - b.late) <= 0.5 && a.drive < b.drive - 0.01);

/**
 * The order to deliver in: every window kept if possible (else as little lateness as possible), then the shortest drive.
 * Up to 8 stops are solved exactly; more use nearest-first plus swaps. Stops with no location go last.
 */
export function planRoute(start: LatLng, now: Date, stops: Stop[]): string[] {
  const placed = stops.filter((s) => s.at), unplaced = stops.filter((s) => !s.at);
  let best = placed.slice();
  if (placed.length <= 8) {
    let bestC = cost(best, start, now);
    const perm = (rest: Stop[], acc: Stop[]) => {
      if (!rest.length) { const c = cost(acc, start, now); if (better(c, bestC)) { bestC = c; best = acc.slice(); } return; }
      for (let i = 0; i < rest.length; i++) perm([...rest.slice(0, i), ...rest.slice(i + 1)], [...acc, rest[i]]);
    };
    perm(placed, []);
  } else {
    // earliest window first, then nearest; then keep swapping pairs while it helps
    best = placed.slice().sort((a, b) => (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity));
    let bestC = cost(best, start, now), improved = true;
    while (improved) {
      improved = false;
      for (let i = 0; i < best.length - 1; i++) for (let j = i + 1; j < best.length; j++) {
        const next = [...best.slice(0, i), ...best.slice(i, j + 1).reverse(), ...best.slice(j + 1)];
        const c = cost(next, start, now);
        if (better(c, bestC)) { best = next; bestC = c; improved = true; }
      }
    }
  }
  return [...best, ...unplaced.sort((a, b) => (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity))].map((s) => s.id);
}
