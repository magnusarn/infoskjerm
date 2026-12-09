"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { DATA_TYPES, REFRESH, type Slide } from "@/lib/types";
import Clock from "./Clock";
import { isQuiet, QUIET } from "@/lib/quiet";
import WeatherView from "./slides/Weather";
import DeparturesView from "./slides/Departures";
import CalendarView from "./slides/Calendar";
import NewsView from "./slides/News";
import Ga4View from "./slides/Ga4";
import MetaView from "./slides/Meta";
import MarketsView from "./slides/Markets";
import SkiView from "./slides/Ski";
import TrafficView from "./slides/Traffic";
import BuyPricesView from "./slides/BuyPrices";
import { IframeView, YoutubeView, ImageView, MessageView } from "./slides/Embeds";
import Garland from "./Garland";
import HomeBoard from "./HomeBoard";
import type { Screen } from "@/lib/types";

type Props = {
  screenId: string;
  name: string;
  slides: Slide[];
  query: { key?: string; demo?: string };
  unprotected: boolean;
  /** ?slide=2 låser visningen til én slide (nyttig ved oppsett) */
  only?: number;
  xmas?: Screen["xmas"];
  layout?: Screen["layout"];
  /** Stille timer for skjermen (null = aldri) */
  quietHours?: { from: string; to: string } | null;
};

type Entry = { data?: any; error?: string; at?: number };

const SOURCES: Record<string, string> = {
  weather: "Værdata: MET Norway / Yr",
  departures: "Sanntid: Entur",
  news: "",
  ga4: "Kilde: Google Analytics 4",
  meta: "Kilde: Meta Ads",
  markets: "Metallpriser: K.A. Rasmussen (LME) · Valuta: Norges Bank",
  buyprices: "Kilde: karasmussen.com/metallpriser",
  traffic: "Reisetid: TomTom · Trafikkmeldinger: Statens vegvesen",
  ski: "Snø: NVE / seNorge (modellberegnet) · Vær og webkamera: MET Norway / Yr",
};

export default function Player({ screenId, name, slides, query, unprotected, only, xmas, layout, quietHours = QUIET }: Props) {
  const [index, setIndex] = useState(only ?? 0);
  const [cache, setCache] = useState<Record<number, Entry>>({});
  const [online, setOnline] = useState(true);
  // Stille timer: vis en merknad om at dataene ikke oppdateres før om morgenen
  const [quiet, setQuiet] = useState(false);
  useEffect(() => {
    const tick = () => setQuiet(isQuiet(undefined, quietHours));
    tick();
    const t = setInterval(tick, 30_000);
    return () => clearInterval(t);
  }, []);
  const stageRef = useRef<HTMLDivElement>(null);

  // ── Skaler 1920×1080-scenen til hvilken som helst skjerm ──
  useEffect(() => {
    const fit = () => {
      const box = stageRef.current?.parentElement;
      const w = box?.clientWidth || window.innerWidth;
      const h = box?.clientHeight || window.innerHeight;
      // Hjemmeskjermen fyller høyere skjermer (iPad er 4:3) ved å gjøre scenen høyere i stedet for å få kanter
      if (layout === "home" && h / w > 1080 / 1920) {
        stageRef.current?.style.setProperty("height", `${Math.round((1920 * h) / w)}px`);
        stageRef.current?.style.setProperty("--scale", String(w / 1920));
        return;
      }
      stageRef.current?.style.removeProperty("height");
      const s = Math.min(w / 1920, h / 1080);
      stageRef.current?.style.setProperty("--scale", String(s));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  // ── Hent data for alle dataslides, og oppdater jevnlig ──
  const load = useCallback(
    async (i: number) => {
      const qs = new URLSearchParams({ screen: screenId, i: String(i) });
      if (query.key) qs.set("key", query.key);
      if (query.demo) qs.set("demo", query.demo);
      try {
        const res = await fetch(`/api/data?${qs}`, { cache: "no-store" });
        const json = await res.json();
        setOnline(true);
        setCache((c) => ({
          ...c,
          // Ved feil beholder vi siste gode data, men noterer feilen
          [i]: res.ok ? { data: json, at: Date.now() } : { ...c[i], error: json.error ?? `Feil ${res.status}` },
        }));
      } catch {
        setOnline(false);
      }
    },
    [screenId, query.key, query.demo]
  );

  useEffect(() => {
    const timers: ReturnType<typeof setInterval>[] = [];
    slides.forEach((s, i) => {
      if (!(DATA_TYPES as readonly string[]).includes(s.type)) return;
      load(i); // alltid én gang ved oppstart, så skjermen aldri står tom
      // Ingen oppdateringer i stille timer (TV-ene er av)
      timers.push(setInterval(() => !isQuiet(undefined, quietHours) && load(i), (s.refresh ?? REFRESH[s.type] ?? 300) * 1000));
    });
    return () => timers.forEach(clearInterval);
  }, [slides, load]);

  // ── Skjul slides som ikke er koblet til ennå (mangler nøkler, lenke eller video) ──
  const hidden = (i: number) => {
    if (only !== undefined) return false;
    const sl = slides[i];
    if (sl.type === "iframe" && !sl.url) return true;
    if (sl.type === "youtube" && !sl.videoId && !sl.playlistId) return true;
    return Boolean(cache[i]?.data?.notConfigured);
  };
  const visible = slides.map((_, i) => i).filter((i) => !hidden(i));

  // Står vi på en slide som nettopp ble skjult, hopp videre med en gang
  useEffect(() => {
    if (hidden(index) && visible.length) setIndex(visible.find((i) => i > index) ?? visible[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cache, index]);

  // ── Rotasjon ──
  // Har noen klikket på en prikk, blir sliden stående i minst 60 sek før rotasjonen fortsetter
  const [holdUntil, setHoldUntil] = useState(0);
  useEffect(() => {
    if (only !== undefined || visible.length < 2) return;
    const next = visible.find((i) => i > index) ?? visible[0];
    const wait = Math.max(slides[index].seconds * 1000, holdUntil - Date.now());
    const t = setTimeout(() => setIndex(next), wait);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, slides, only, visible.join(","), holdUntil]);

  const goTo = useCallback((i: number) => {
    setIndex(i);
    setHoldUntil(Date.now() + 60_000);
  }, []);

  // Piltaster bytter slide (nyttig med tastatur eller fjernkontroll)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      const pos = visible.indexOf(index);
      const step = e.key === "ArrowRight" ? 1 : -1;
      goTo(visible[(pos + step + visible.length) % visible.length]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, index, goTo]);

  // Vis musepekeren bare når musen beveges (skjult på TV-en ellers)
  const [pointer, setPointer] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const onMove = () => {
      setPointer(true);
      clearTimeout(t);
      t = setTimeout(() => setPointer(false), 3000);
    };
    window.addEventListener("mousemove", onMove);
    return () => (window.removeEventListener("mousemove", onMove), clearTimeout(t));
  }, []);

  // ── Last siden på nytt ved ny deploy, hver 6. time, og når stille timer er over ──
  useEffect(() => {
    let first: string | undefined;
    let wasQuiet = isQuiet(undefined, quietHours);
    const check = async () => {
      const quiet = isQuiet(undefined, quietHours);
      if (wasQuiet && !quiet) return location.reload(); // morgen: ny versjon og ferske data
      wasQuiet = quiet;
      if (quiet) return; // ingen kall mens TV-ene er av
      try {
        const { version } = await (await fetch("/api/version", { cache: "no-store" })).json();
        if (first === undefined) first = version;
        else if (version !== first) location.reload();
      } catch {}
    };
    check();
    const a = setInterval(check, 2 * 60_000);
    const b = setTimeout(() => !isQuiet(undefined, quietHours) && location.reload(), 6 * 3600_000);
    return () => (clearInterval(a), clearTimeout(b));
  }, []);

  // ── Hjemmeskjerm: alt på én side, ingen rotasjon ──
  if (layout === "home") {
    return (
      <div className={`viewport home-viewport${pointer ? " pointer" : ""}`}>
        <div className="stage home-stage" ref={stageRef}>
          <HomeBoard slides={slides} cache={cache} online={online} quiet={quiet ? quietHours : null} demo={query.demo === "1"} />
        </div>
      </div>
    );
  }

  if (!visible.length) {
    return (
      <div className="viewport">
        <div className="stage" ref={stageRef}>
          <header className="topbar">
            <div className="brand">{name}</div>
            <Clock />
          </header>
        </div>
      </div>
    );
  }

  const slide = slides[index];
  const entry = cache[index];
  const source = slide.type === "news" ? `Kilder: ${slide.feeds.map((f) => f.name).join(", ")}` : SOURCES[slide.type] ?? "";
  const fullBleed = slide.type === "youtube" || slide.type === "image";

  return (
    <div className={pointer ? "viewport pointer" : "viewport"}>
      <div className="stage" ref={stageRef}>
        {xmas && !fullBleed && <Garland fasten={xmas.fasten} offset={xmas.offset} />}
        {!fullBleed && (
          <header className="topbar">
            <div className="brand">{name}</div>
            <Clock />
          </header>
        )}

        <main className={fullBleed ? "content full" : "content"} key={index}>
          <SlideView slide={slide} entry={entry} active />
        </main>

        <footer className={fullBleed ? "bottombar overlay" : "bottombar"}>
          <div className="dots">
            {visible.map((i) => (
              <button
                key={i}
                type="button"
                className={i === index ? "dot on" : "dot"}
                onClick={() => goTo(i)}
                title={slideName(slides[i])}
                aria-label={`Vis ${slideName(slides[i])}`}
              />
            ))}
          </div>
          <div className="meta">
            {quiet && (
              <span className="quiet-note">
                Henter ikke nye data etter kl. {quietHours?.from} · oppdateres igjen kl. {quietHours?.to}
              </span>
            )}
            {unprotected && <span className="warn">Ikke beskyttet – sett SCREEN_KEY</span>}
            {!online && <span className="warn">Frakoblet – viser siste data</span>}
            {entry?.error && entry.data && <span className="warn">Kunne ikke oppdatere</span>}
            {query.demo === "1" && <span className="demo">DEMO-DATA</span>}
            <span>{source}</span>
          </div>
          {only === undefined && visible.length > 1 && (
            <div className="progress" key={`p${index}`} style={{ animationDuration: `${slide.seconds}s` }} />
          )}
        </footer>
      </div>
    </div>
  );
}

function slideName(s: Slide) {
  if ("title" in s && s.title) return s.title;
  return { weather: "Været", departures: "Avganger", youtube: "Video", image: "Bilde", message: "Melding" }[s.type as string] ?? s.type;
}

function SlideView({ slide, entry, active }: { slide: Slide; entry?: Entry; active: boolean }) {
  const isData = (DATA_TYPES as readonly string[]).includes(slide.type);
  if (isData) {
    if (!entry?.data) {
      return entry?.error ? (
        <div className="status error">
          <h2>Fikk ikke hentet data</h2>
          <p>{entry.error}</p>
        </div>
      ) : (
        <div className="status">Laster …</div>
      );
    }
    if (entry.data.notConfigured) {
      return (
        <div className="status setup">
          <h2>Ikke koblet til ennå</h2>
          <p>{entry.data.hint}</p>
        </div>
      );
    }
  }
  const d = entry?.data;
  switch (slide.type) {
    case "weather":
      return <WeatherView d={d} />;
    case "departures":
      return <DeparturesView d={d} />;
    case "calendar":
      return <CalendarView d={d} title={slide.title} />;
    case "news":
      return <NewsView d={d} title={slide.title} />;
    case "ga4":
      return <Ga4View d={d} title={slide.title} />;
    case "meta":
      return <MetaView d={d} title={slide.title} />;
    case "markets":
      return <MarketsView d={d} title={slide.title} />;
    case "buyprices":
      return <BuyPricesView d={d} title={slide.title} />;
    case "traffic":
      return <TrafficView d={d} title={slide.title} />;
    case "ski":
      return <SkiView d={d} title={slide.title} />;
    case "iframe":
      return <IframeView slide={slide} />;
    case "youtube":
      return active ? <YoutubeView slide={slide} /> : null;
    case "image":
      return <ImageView slide={slide} />;
    case "message":
      return <MessageView slide={slide} />;
  }
}
