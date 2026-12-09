import type { CalEvent } from "./calendar";

/**
 * Norske høytider og offentlige fridager, regnet ut lokalt (ingen nettkall).
 * Påskedatoen regnes med den gregorianske påskeformelen; de bevegelige dagene følger av den.
 * `fridag: true` = offentlig høytidsdag (lovfestet fridag).
 */

type Day = { title: string; date: Date; fridag?: boolean };

/** Første påskedag (Meeus/Jones/Butcher) */
function easter(y: number) {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(y, month - 1, day));
}

const d = (y: number, m: number, day: number) => new Date(Date.UTC(y, m - 1, day));
const plus = (date: Date, days: number) => new Date(date.getTime() + days * 86400_000);
/** n-te søndag i måneden (n = 1, 2, …) */
const nthSunday = (y: number, m: number, n: number) => {
  const first = d(y, m, 1);
  return plus(first, ((7 - first.getUTCDay()) % 7) + (n - 1) * 7);
};

function daysOfYear(y: number): Day[] {
  const e = easter(y);
  const christmas = d(y, 12, 25);
  const advent4 = plus(christmas, -(christmas.getUTCDay() || 7)); // søndagen før 1. juledag
  return [
    { title: "Første nyttårsdag", date: d(y, 1, 1), fridag: true },
    { title: "Samefolkets dag", date: d(y, 2, 6) },
    { title: "Morsdag", date: nthSunday(y, 2, 2) },
    { title: "Fastelavnssøndag", date: plus(e, -49) },
    { title: "Palmesøndag", date: plus(e, -7) },
    { title: "Skjærtorsdag", date: plus(e, -3), fridag: true },
    { title: "Langfredag", date: plus(e, -2), fridag: true },
    { title: "Påskeaften", date: plus(e, -1) },
    { title: "Første påskedag", date: e, fridag: true },
    { title: "Andre påskedag", date: plus(e, 1), fridag: true },
    { title: "Arbeidernes dag", date: d(y, 5, 1), fridag: true },
    { title: "Grunnlovsdag", date: d(y, 5, 17), fridag: true },
    { title: "Kristi himmelfartsdag", date: plus(e, 39), fridag: true },
    { title: "Pinseaften", date: plus(e, 48) },
    { title: "Første pinsedag", date: plus(e, 49), fridag: true },
    { title: "Andre pinsedag", date: plus(e, 50), fridag: true },
    { title: "Sankthansaften", date: d(y, 6, 23) },
    { title: "Halloween", date: d(y, 10, 31) },
    { title: "Farsdag", date: nthSunday(y, 11, 2) },
    { title: "Første søndag i advent", date: plus(advent4, -21) },
    { title: "Andre søndag i advent", date: plus(advent4, -14) },
    { title: "Tredje søndag i advent", date: plus(advent4, -7) },
    { title: "Fjerde søndag i advent", date: advent4 },
    { title: "Luciadagen", date: d(y, 12, 13) },
    { title: "Lille julaften", date: d(y, 12, 23) },
    { title: "Julaften", date: d(y, 12, 24) },
    { title: "Første juledag", date: christmas, fridag: true },
    { title: "Andre juledag", date: d(y, 12, 26), fridag: true },
    { title: "Nyttårsaften", date: d(y, 12, 31) },
  ];
}

/** Midnatt norsk tid for en dato (UTC-dato inn), som ISO-tid */
function osloMidnight(date: Date) {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth();
  const day = date.getUTCDate();
  // Oslos forskyvning ved midnatt den dagen (1 t vinter, 2 t sommer). Måles ved midnatt UTC,
  // ikke midt på dagen, så sommertidsdagene (siste søndag i mars og oktober) blir riktige.
  const probe = new Date(Date.UTC(y, m, day, 0));
  const offset = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Oslo", hour: "2-digit", hourCycle: "h23" }).format(probe));
  return new Date(Date.UTC(y, m, day) - offset * 3600_000);
}

export function holidayEvents(from: Date, to: Date, cal: string, color: string): CalEvent[] {
  const years = new Set([from.getUTCFullYear(), to.getUTCFullYear()]);
  const out: CalEvent[] = [];
  for (const y of years) {
    for (const h of daysOfYear(y)) {
      const start = osloMidnight(h.date);
      const end = osloMidnight(plus(h.date, 1));
      if (end <= from || start >= to) continue;
      out.push({
        title: h.title,
        start: start.toISOString(),
        end: end.toISOString(),
        allDay: true,
        tag: h.fridag ? "fridag" : undefined,
        description: h.fridag ? "Offentlig høytidsdag (fridag)." : undefined,
        cal,
        color,
      });
    }
  }
  return out;
}
