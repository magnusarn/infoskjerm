"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Slide } from "@/lib/types";
import type { WeatherData } from "@/lib/sources/weather";
import type { DeparturesData, BoardData, Departure } from "@/lib/sources/departures";
import type { CalendarData, CalEvent } from "@/lib/sources/calendar";
import { weatherSymbol } from "./format";

/**
 * Hjemmeskjermen: alt på én side, papirpalett, rolig og enkelt.
 * Klokke og dato øverst, så tre spalter: været, avganger (med gangtid) og kalender.
 */

type Entry = { data?: any; error?: string; at?: number };
const TZ = "Europe/Oslo";

const fmt = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("nb-NO", { timeZone: TZ, ...o }).format(d);
const hm = (d: Date) => fmt(d, { hour: "2-digit", minute: "2-digit" });
const dayKey = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: TZ });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function useNow(ms: number) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export default function HomeBoard({
  slides,
  cache,
  online,
  quiet,
  demo,
}: {
  slides: Slide[];
  cache: Record<number, Entry>;
  online: boolean;
  quiet: { from: string; to: string } | null;
  demo: boolean;
}) {
  const now = useNow(10_000);
  const calRef = useFit(cache);
  const at = (type: Slide["type"]) => {
    const i = slides.findIndex((s) => s.type === type);
    return i < 0 ? undefined : cache[i];
  };
  const failed = [at("weather"), at("departures"), at("calendar")].some((e) => e?.error && e.data);
  // Nattmodus i stille timer: nesten svart skjerm med en dempet klokke (hviler skjermen, lyser ikke opp gangen).
  // Trykk viser hele skjermen i ett minutt.
  const [peekUntil, setPeekUntil] = useState(0);
  const night = Boolean(quiet) && (now?.getTime() ?? 0) > peekUntil;
  // Mørk bakgrunn også i kantene rundt bildet (iPad har annet format enn 16:9)
  useEffect(() => {
    document.body.classList.toggle("hb-is-night", night);
  }, [night]);
  const fs = useFullscreen();
  const shift = usePixelShift();
  // Trykk på en kalenderhendelse viser hele teksten i et kort; lukkes ved trykk eller etter 20 sek
  const [open, setOpen] = useState<CalEvent | null>(null);
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => setOpen(null), 20_000);
    return () => clearTimeout(t);
  }, [open]);
  useWakeLock();

  if (night) {
    return (
      <div className="hb-night" onClick={() => setPeekUntil(Date.now() + 60_000)}>
        <div className="hb-night-clock" style={{ transform: `translate(${shift.x * 6}px, ${shift.y * 8}px)` }}>
          {now ? hm(now) : ""}
          <div className="hb-night-date">{now ? cap(fmt(now, { weekday: "long", day: "numeric", month: "long" })) : ""}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="hb" style={{ transform: `translate(${shift.x}px, ${shift.y}px)` }}>
      <header className="hb-head">
        <div className="hb-date">{now ? cap(fmt(now, { weekday: "long", day: "numeric", month: "long" })) : ""}</div>
        <div className="hb-clock">{now ? hm(now) : ""}</div>
      </header>

      {quiet && (
        <div className="hb-peek">
          Nattmodus: dataene oppdateres ikke mellom kl. {quiet.from} og {quiet.to}, så avgangene kan mangle og være utdaterte.
          Skjermen går tilbake til klokka om ett minutt.
        </div>
      )}

      <div className="hb-cols">
        <section className="hb-col hb-weather">
          <Panel entry={at("weather")}>{(d: WeatherData) => <Weather d={d} />}</Panel>
        </section>
        <section className="hb-col hb-dep">
          <h2 className="hb-h">Avganger</h2>
          <Panel entry={at("departures")}>{(d: DeparturesData) => now && <Departures d={d} now={now} />}</Panel>
        </section>
        <section className="hb-col hb-cal" ref={calRef}>
          <Panel entry={at("calendar")}>{(d: CalendarData) => now && <Calendar d={d} now={now} onOpen={setOpen} />}</Panel>
        </section>
      </div>

      {open && <EventCard e={open} onClose={() => setOpen(null)} />}

      <footer className="hb-foot">
        <span>Vær: MET Norway / Yr · Sanntid: Entur · Kalender: Google</span>
        <span className="hb-flags">
          {quiet && (
            <span className="hb-flag">
              Henter ikke nye data etter kl. {quiet.from} · oppdateres igjen kl. {quiet.to}
            </span>
          )}
          {!online && <span className="hb-flag warn">Frakoblet – viser siste data</span>}
          {online && failed && <span className="hb-flag warn">Kunne ikke oppdatere alt</span>}
          {demo && <span className="hb-flag">Demo-data</span>}
          {fs.canEnter && (
            <button type="button" className="hb-flag hb-fs" onClick={fs.enter}>
              ⛶ Fullskjerm
            </button>
          )}
        </span>
      </footer>
    </div>
  );
}

/**
 * Fullskjerm-knapp: vises bare når nettleseren støtter det og siden ikke allerede er i fullskjerm
 * eller åpnet fra Hjem-skjermen (da er den allerede uten menyer).
 * Merk: fullskjerm i nettleseren avsluttes når siden lastes på nytt (om morgenen og ved ny versjon),
 * så på iPad er «Legg til på Hjem-skjerm» det som varer.
 */
function useFullscreen() {
  const [state, setState] = useState({ canEnter: false });
  useEffect(() => {
    const el: any = document.documentElement;
    const update = () => {
      const doc: any = document;
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone === true;
      const inFs = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
      const supported = Boolean(el.requestFullscreen || el.webkitRequestFullscreen);
      setState({ canEnter: supported && !standalone && !inFs });
    };
    update();
    document.addEventListener("fullscreenchange", update);
    document.addEventListener("webkitfullscreenchange", update);
    return () => {
      document.removeEventListener("fullscreenchange", update);
      document.removeEventListener("webkitfullscreenchange", update);
    };
  }, []);
  const enter = () => {
    const el: any = document.documentElement;
    (el.requestFullscreen ?? el.webkitRequestFullscreen)?.call(el);
  };
  return { ...state, enter };
}

/**
 * Skånsom mot innbrenning (OLED-skjermer): hele bildet flyttes noen få piksler i en langsom sirkel
 * hvert 4. minutt, så faste streker og overskrifter aldri står på nøyaktig samme sted i timevis.
 * Bevegelsen er så liten og sakte at den ikke merkes.
 */
function usePixelShift() {
  const [pos, setPos] = useState({ x: 0, y: 0 });
  useEffect(() => {
    let step = 0;
    const t = setInterval(() => {
      step = (step + 1) % 12;
      const a = (step / 12) * 2 * Math.PI;
      setPos({ x: Math.round(Math.cos(a) * 8), y: Math.round(Math.sin(a) * 6) });
    }, 4 * 60_000);
    return () => clearInterval(t);
  }, []);
  return pos;
}

/** Holder skjermen våken (iPad/nettbrett) så lenge siden er synlig */
function useWakeLock() {
  useEffect(() => {
    const nav: any = navigator;
    if (!nav.wakeLock) return;
    let lock: any;
    const take = async () => {
      try {
        if (document.visibilityState === "visible") lock = await nav.wakeLock.request("screen");
      } catch {
        /* ikke tillatt nå – prøver igjen ved neste trykk eller når siden blir synlig */
      }
    };
    take();
    document.addEventListener("visibilitychange", take);
    document.addEventListener("click", take);
    return () => {
      document.removeEventListener("visibilitychange", take);
      document.removeEventListener("click", take);
      lock?.release?.().catch?.(() => {});
    };
  }, []);
}

/**
 * Kalenderen viser så mange hendelser som får plass: hendelser (og dager) som ville gått
 * under kanten skjules helt i stedet for å bli kuttet på midten.
 */
function useFit(dep: unknown) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const col = ref.current;
    if (!col) return;
    col.querySelectorAll(".cut").forEach((el) => el.classList.remove("cut"));
    const limit = col.getBoundingClientRect().bottom;
    let full = false;
    col.querySelectorAll<HTMLElement>(".hb-cal-day").forEach((day) => {
      if (full) return day.classList.add("cut");
      const evs = [...day.querySelectorAll<HTMLElement>(".hb-ev")];
      evs.forEach((ev) => {
        if (full || ev.getBoundingClientRect().bottom > limit) {
          full = true;
          ev.classList.add("cut");
        }
      });
      if (evs.every((ev) => ev.classList.contains("cut"))) day.classList.add("cut");
    });
  });
  void dep;
  return ref;
}

function Panel<T>({ entry, children }: { entry?: Entry; children: (d: T) => React.ReactNode }) {
  if (!entry?.data) return <p className="hb-muted">{entry?.error ? `Fikk ikke hentet data (${entry.error})` : "Henter …"}</p>;
  return <>{children(entry.data as T)}</>;
}

/* ── Været ─────────────────────────────────────────── */

function Weather({ d }: { d: WeatherData }) {
  const sym = weatherSymbol(d.now.symbol);
  const today = d.days[0];
  return (
    <>
      <h2 className="hb-h">Været på {d.place}</h2>
      <div className="hb-now">
        <WxIcon code={d.now.symbol} size={112} />
        <div className="hb-temp">{Math.round(d.now.temp)}°</div>
      </div>
      <div className="hb-desc">
        {sym.text}
        {today && (
          <span className="hb-muted">
            {" "}
            · {Math.round(today.max)}° / {Math.round(today.min)}°
          </span>
        )}
      </div>
      <div className="hb-muted hb-wind">
        Vind {Math.round(d.now.wind)} m/s{d.now.precip > 0 ? ` · ${d.now.precip.toFixed(1).replace(".", ",")} mm neste time` : ""}
      </div>

      <div className="hb-hours">
        {d.hours.slice(1, 7).map((h) => (
          <div key={h.time} className="hb-hour">
            <div className="hb-muted">{fmt(new Date(h.time), { hour: "2-digit" })}</div>
            <WxIcon code={h.symbol} size={40} />
            <div>{Math.round(h.temp)}°</div>
          </div>
        ))}
      </div>

      <div className="hb-days">
        {d.days.slice(1, 5).map((day) => (
          <div key={day.date} className="hb-day">
            <span className="hb-day-name">{cap(fmt(new Date(`${day.date}T12:00:00`), { weekday: "long" }))}</span>
            <WxIcon code={day.symbol} size={36} />
            <span className="hb-day-t">
              {Math.round(day.max)}° <span className="hb-muted">{Math.round(day.min)}°</span>
            </span>
            <span className="hb-muted hb-day-p">{day.precip >= 0.5 ? `${Math.round(day.precip)} mm` : ""}</span>
          </div>
        ))}
      </div>
    </>
  );
}

/** Dempede farger, så ikonene skiller seg fra temperaturen uten å skrike */
const WX = { sun: "#c4913a", moon: "#8a819b", cloud: "#7d858d", rain: "#4f7a9a", snow: "#86a3bb", fog: "#9a948a", bolt: "#c4913a" };

/** Enkle strekikoner som passer papirpaletten (i stedet for emoji) */
function WxIcon({ code, size }: { code: string; size: number }) {
  const night = code.endsWith("_night");
  const c = code.replace(/_(day|night|polartwilight)$/, "");
  const sun = (cx: number, cy: number, r: number) => (
    <g stroke={WX.sun}>
      <circle cx={cx} cy={cy} r={r} fill="#f1dfb8" />
      {Array.from({ length: 8 }, (_, k) => {
        const a = (k * Math.PI) / 4;
        return <line key={k} x1={cx + Math.cos(a) * (r + 4)} y1={cy + Math.sin(a) * (r + 4)} x2={cx + Math.cos(a) * (r + 8)} y2={cy + Math.sin(a) * (r + 8)} />;
      })}
    </g>
  );
  const moon = (cx: number, cy: number) => <path d={`M${cx + 4},${cy - 11} a11,11 0 1,0 8,16 a9,9 0 1,1 -8,-16z`} stroke={WX.moon} fill="#e4e0ea" />;
  const cloud = <path d="M15,40 h28 a9,9 0 0,0 0,-18 a12,12 0 0,0 -23,-3 a10,10 0 0,0 -5,21z" stroke={WX.cloud} fill="#e9e6df" />;
  const drops = (n: number) => Array.from({ length: n }, (_, k) => <line key={k} x1={20 + k * 9} y1={45} x2={17 + k * 9} y2={53} stroke={WX.rain} />);
  const flakes = (n: number) => Array.from({ length: n }, (_, k) => <circle key={k} cx={20 + k * 9} cy={50} r={1.9} fill={WX.snow} stroke={WX.snow} />);

  let body: React.ReactNode;
  if (c === "clearsky") body = night ? moon(30, 30) : sun(30, 30, 10);
  else if (c === "fair" || c === "partlycloudy")
    body = (
      <>
        {night ? moon(22, 22) : sun(22, 22, 8)}
        {cloud}
      </>
    );
  else if (c === "fog")
    body = (
      <>
        {[22, 30, 38].map((y, k) => (
          <line key={y} x1={12 + k * 3} y1={y} x2={48 - k * 3} y2={y} stroke={WX.fog} />
        ))}
      </>
    );
  else {
    const rain = c.includes("rain") ? (c.startsWith("heavy") ? 4 : c.startsWith("light") ? 2 : 3) : 0;
    const snow = c.includes("snow") ? 3 : 0;
    const sleet = c.includes("sleet");
    body = (
      <>
        {cloud}
        {c.includes("thunder") && <path d="M31,42 l-5,9 h6 l-4,8" stroke={WX.bolt} />}
        {!c.includes("thunder") && rain > 0 && drops(rain)}
        {snow > 0 && flakes(snow)}
        {sleet && (
          <>
            {drops(2)}
            <circle cx={38} cy={50} r={1.9} fill={WX.snow} stroke={WX.snow} />
          </>
        )}
      </>
    );
  }
  return (
    <svg className="hb-wx" width={size} height={size} viewBox="0 0 60 60" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {body}
    </svg>
  );
}

/* ── Avganger ──────────────────────────────────────── */

function Departures({ d, now }: { d: DeparturesData; now: Date }) {
  return (
    <div className="hb-boards">
      {d.boards.map((b) => (
        <Board key={b.title} b={b} now={now} />
      ))}
    </div>
  );
}

function Board({ b, now }: { b: BoardData; now: Date }) {
  const walk = b.walkMinutes;
  const rows = b.departures
    .map((dep) => ({ dep, min: Math.floor((new Date(dep.expected).getTime() - now.getTime()) / 60_000) }))
    .filter(({ min }) => min >= 0 && (walk === undefined || min >= walk))
    .slice(0, b.max ?? 4);
  return (
    <div className="hb-board">
      <div className="hb-board-h">
        <span>{b.title}</span>
        {walk !== undefined && <span className="hb-muted">{walk} min å gå</span>}
      </div>
      {rows.length === 0 && <p className="hb-muted hb-row">Ingen avganger du rekker den neste timen</p>}
      {rows.map(({ dep, min }) => (
        <Row key={`${dep.line}${dep.aimed}`} dep={dep} min={min} walk={walk} />
      ))}
      {b.notices[0] && <p className="hb-notice">{b.notices[0]}</p>}
    </div>
  );
}

function Row({ dep, min, walk }: { dep: Departure; min: number; walk?: number }) {
  const leave = walk !== undefined ? min - walk : undefined;
  const late = dep.expected !== dep.aimed && Math.abs(new Date(dep.expected).getTime() - new Date(dep.aimed).getTime()) >= 120_000;
  return (
    <div className={dep.cancelled ? "hb-row cancelled" : "hb-row"}>
      <span className="hb-line">{dep.line}</span>
      <span className="hb-dest">{dep.destination}</span>
      {leave !== undefined && leave <= 1 && !dep.cancelled && <span className="hb-go">Gå nå</span>}
      <span className="hb-when">
        {dep.cancelled ? "Innstilt" : min === 0 ? "nå" : min < 15 ? `${min} min` : hm(new Date(dep.expected))}
        {late && !dep.cancelled && min >= 15 && <span className="hb-muted"> (forsinket)</span>}
      </span>
    </div>
  );
}

/* ── Kalender ──────────────────────────────────────── */

/** Stikkord som gir kake foran hendelsen */
// «Bursdagskort» og «bursdagsgave» er ikke bursdager i seg selv
const CAKE = /(bursdag|fødselsdag)(?!s?(kort|gave))|bday|birthday/i;

/** Liten strektegnet kake i samme stil som værikonene */
function Cake() {
  return (
    <svg className="hb-cake" width={36} height={36} viewBox="0 0 30 30" fill="none" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-label="Bursdag">
      <path d="M15,4.5 c-1.6,1.8 -1.6,3.4 0,4.2 c1.6,-0.8 1.6,-2.4 0,-4.2z" fill="#e8b25a" stroke="#c4913a" />
      <line x1={15} y1={9} x2={15} y2={13} stroke="#7d858d" />
      <rect x={6} y={13} width={18} height={11} rx={2} fill="#f3dccf" stroke="#b8643e" />
      <path d="M6,17.5 c2,1.6 4,1.6 6,0 c2,1.6 4,1.6 6,0 c2,1.6 4,1.6 6,0" stroke="#b8643e" />
      <line x1={4} y1={24} x2={26} y2={24} stroke="#7d858d" />
    </svg>
  );
}

function EventCard({ e, onClose }: { e: CalEvent; onClose: () => void }) {
  const start = new Date(e.start);
  const end = new Date(e.end);
  const sameDay = dayKey(start) === dayKey(new Date(end.getTime() - 1));
  const when = e.allDay
    ? sameDay
      ? `${cap(fmt(start, { weekday: "long", day: "numeric", month: "long" }))} · hele dagen`
      : `${fmt(start, { day: "numeric", month: "long" })} – ${fmt(new Date(end.getTime() - 1), { day: "numeric", month: "long" })}`
    : `${cap(fmt(start, { weekday: "long", day: "numeric", month: "long" }))} · ${hm(start)}–${hm(end)}`;
  return (
    <div className="hb-overlay" onClick={onClose}>
      <div className="hb-card" style={{ borderTopColor: e.color ?? "var(--ink)" }}>
        {e.cal && (
          <div className="hb-card-cal">
            <i style={{ background: e.color }} />
            {e.cal}
          </div>
        )}
        <h3 className="hb-card-title">
          {CAKE.test(e.title) && <Cake />}
          {e.title}
        </h3>
        <div className="hb-card-when">{when}</div>
        {e.location && <div className="hb-card-loc">{e.location}</div>}
        {e.description && <p className="hb-card-desc">{e.description}</p>}
        <div className="hb-card-close">Trykk for å lukke</div>
      </div>
    </div>
  );
}

function Calendar({ d, now, onOpen }: { d: CalendarData; now: Date; onOpen: (e: CalEvent) => void }) {
  if ("notConfigured" in d) {
    return (
      <>
        <h2 className="hb-h">Kalender</h2>
        <p className="hb-muted">Kalenderen er ikke koblet til ennå.</p>
      </>
    );
  }
  const today = dayKey(now);
  const tomorrow = dayKey(new Date(now.getTime() + 86400_000));
  const groups = new Map<string, CalEvent[]>();
  for (const e of d.events) {
    // Hendelser som startet før i dag (pågående) havner under i dag
    const k = e.start < now.toISOString() && dayKey(new Date(e.start)) < today ? today : dayKey(new Date(e.start));
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }
  const label = (k: string) =>
    k === today ? "I dag" : k === tomorrow ? "I morgen" : cap(fmt(new Date(`${k}T12:00:00`), { weekday: "long", day: "numeric", month: "long" }));

  return (
    <>
      <div className="hb-cal-h">
        <h2 className="hb-h">Kalender</h2>
        {d.calendars && (
          <div className="hb-legend">
            {d.calendars.map((c) => (
              <span key={c.name} className={c.error ? "hb-key off" : "hb-key"}>
                <i style={{ background: c.color }} />
                {c.name}
              </span>
            ))}
          </div>
        )}
      </div>
      {d.events.length === 0 && <p className="hb-muted">Ingenting i kalenderen den neste uka.</p>}
      <div className="hb-days-list">
        {[...groups.entries()].map(([k, evs]) => (
          <div key={k} className={k === today || k === tomorrow ? "hb-cal-day near" : "hb-cal-day later"}>
            <div className="hb-cal-label">{label(k)}</div>
            {evs.map((e) => {
              const start = new Date(e.start);
              const end = new Date(e.end);
              const ongoing = !e.allDay && start <= now && end > now;
              return (
                <div key={`${e.cal}${e.start}${e.title}`} className={ongoing ? "hb-ev now" : "hb-ev"} onClick={() => onOpen(e)}>
                  <i className="hb-bar" style={{ background: e.color ?? "var(--ink)" }} />
                  <span className="hb-ev-t">{e.allDay ? "Hele dagen" : `${hm(start)}–${hm(end)}`}</span>
                  <span className="hb-ev-title">
                    {CAKE.test(e.title) && <Cake />}
                    {e.title}
                    {e.tag && <span className="hb-ev-tag"> · {e.tag}</span>}
                  </span>
                  {ongoing && <span className="hb-ev-now">nå</span>}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </>
  );
}
