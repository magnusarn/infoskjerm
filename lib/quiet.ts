/**
 * Stille timer: TV-ene er av mellom ca. 16 og 08 på hverdager, så da henter skjermene ingen data.
 * Det sparer funksjonskall og CPU hos Vercel og kall mot Entur, TomTom osv.
 * Siden lastes på nytt når stille timer er over, så alt er ferskt når TV-ene slås på.
 * Tidene gjelder norsk tid (Europe/Oslo), uansett hvilken tidssone TV-en står i.
 */
export const QUIET = { from: "16:10", to: "07:55" };

const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

export function osloMinutes(d = new Date()) {
  const [h, m] = new Intl.DateTimeFormat("nb-NO", { timeZone: "Europe/Oslo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .format(d)
    .split(":")
    .map(Number);
  return h * 60 + m;
}

export function isQuiet(d = new Date(), q: { from: string; to: string } | null = QUIET) {
  if (!q) return false;
  const now = osloMinutes(d);
  const from = minutes(q.from);
  const to = minutes(q.to);
  return from > to ? now >= from || now < to : now >= from && now < to;
}
