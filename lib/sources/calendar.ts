import ical, { type VEvent } from "node-ical";
import type { CalendarSlide } from "../types";
import { holidayEvents } from "./holidays";

export type CalEvent = {
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  location?: string;
  /** Kort merknad etter tittelen, f.eks. «fridag» */
  tag?: string;
  /** Beskrivelsen fra kalenderen (forkortet) */
  description?: string;
  /** Navn og farge på kalenderen hendelsen kommer fra (når slide har flere kalendere) */
  cal?: string;
  color?: string;
};
export type CalendarData =
  | { events: CalEvent[]; calendars?: { name: string; color: string; error?: string; count?: number }[] }
  | { notConfigured: true; hint: string };

/**
 * Leser publiserte kalendere (ICS-lenker).
 * Google: Kalenderinnstillinger → velg kalenderen → «Hemmelig adresse i iCal-format».
 * Outlook: Innstillinger → Kalender → Delte kalendere → Publiser en kalender → ICS-lenken.
 *
 * Én kalender: lenken i CALENDAR_ICS_URL.
 * Flere kalendere med hver sin farge: `calendars` på sliden, hver med sin miljøvariabel.
 * Kalendere uten lenke hoppes over; mangler alle, skjules sliden.
 */
export async function getCalendar(s: CalendarSlide): Promise<CalendarData> {
  const sources = s.calendars?.length
    ? s.calendars.map((c) => ({ ...c, url: process.env[c.env] }))
    : [{ name: "", color: "", env: "CALENDAR_ICS_URL", url: process.env.CALENDAR_ICS_URL }];
  const active = sources.filter((c) => c.url);
  if (!active.length && !s.holidays) {
    return { notConfigured: true, hint: `Legg inn ICS-lenken i ${sources.map((c) => c.env).join(" / ")}` };
  }

  const from = new Date();
  from.setHours(0, 0, 0, 0);
  const to = new Date(from.getTime() + (s.days ?? 7) * 86400_000);
  const now = new Date();

  const results = await Promise.all(
    active.map(async (c) => {
      try {
        // Ikke Vercel-cache: én skjerm leser kalenderen, så cachen sparer ingenting, men koster skrivinger
        const res = await fetch(c.url!, { cache: "no-store" });
        if (!res.ok) throw new Error(`svarte ${res.status}`);
        const text = await res.text();
        // Feil lenke (f.eks. delingslenke eller offentlig adresse til en privat kalender) gir en nettside, ikke en kalender
        if (!text.includes("BEGIN:VCALENDAR")) throw new Error("lenken er ikke en iCal-kalender");
        return { c, events: parse(text, from, to, c.name || undefined, c.color || undefined), error: undefined };
      } catch (e) {
        console.error("[calendar]", c.env, e);
        return { c, events: null, error: (e as Error).message };
      }
    })
  );
  if (results.length && results.every((r) => r.events === null) && !s.holidays) {
    throw new Error(`Fikk ikke hentet kalenderen: ${results.map((r) => `${r.c.name || r.c.env} ${r.error}`).join("; ")}`);
  }

  const holidays = s.holidays ? holidayEvents(from, to, s.holidays.name, s.holidays.color) : [];
  const events = [...holidays, ...results.flatMap((r) => r.events ?? [])]
    .filter((e) => new Date(e.end) > now)
    .sort((a, b) => a.start.localeCompare(b.start) || Number(b.allDay) - Number(a.allDay));
  return {
    events: events.slice(0, s.max ?? 12),
    calendars: s.calendars?.length
      ? [
          ...results.map((r) => ({ name: r.c.name, color: r.c.color, error: r.error, count: r.events?.length })),
          ...(s.holidays ? [{ name: s.holidays.name, color: s.holidays.color, count: holidays.length }] : []),
        ]
      : undefined,
  };
}

function parse(text: string, from: Date, to: Date, cal?: string, color?: string): CalEvent[] {
  const data = ical.sync.parseICS(text);
  const out: CalEvent[] = [];
  for (const item of Object.values(data)) {
    if (!item || (item as any).type !== "VEVENT") continue;
    const ev = item as VEvent;
    try {
      for (const inst of ical.expandRecurringEvent(ev, { from, to, expandOngoing: true })) {
        const summary: any = inst.summary;
        out.push({
          title: (typeof summary === "string" ? summary : summary?.val) || "(uten tittel)",
          start: new Date(inst.start).toISOString(),
          end: new Date(inst.end ?? inst.start).toISOString(),
          allDay: Boolean(inst.isFullDay),
          location: typeof ev.location === "string" ? ev.location : undefined,
          description: typeof ev.description === "string" && ev.description.trim() ? ev.description.trim().slice(0, 600) : undefined,
          cal,
          color,
        });
      }
    } catch {
      /* hopp over hendelser som ikke lar seg tolke */
    }
  }
  return out;
}
