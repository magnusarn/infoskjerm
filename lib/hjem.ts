import type { Screen } from "./types";

/**
 * ── Hjemmeskjerm (privat) ──
 * Magnus' skjerm i gangen hjemme. Holdes helt adskilt fra kontorskjermene:
 * - skjult: står ikke i oversikten, og adressen gir 404 uten riktig nøkkel
 * - egen nøkkel i HJEM_KEY (kontornøkkelen SCREEN_KEY åpner den ikke, og omvendt)
 * - kalenderlenkene ligger bare i miljøvariabler i Vercel, aldri i koden
 * - all hjemmeinformasjon står i denne fila. Når appen flyttes til KAR, slettes fila og linjen i config.ts.
 *
 * Adresse: /skjerm/hjemmeskjerm?key=<HJEM_KEY>
 */

const HJEM = { place: "Ensjø", lat: 59.919356, lon: 10.792212 }; // Stålverkskroken 36

/** Mot sentrum = avganger som stopper på en av disse senere på turen */
const SENTRUM_T = ["Jernbanetorget", "Stortinget"];

export const HJEMMESKJERM: Screen = {
  name: "Hjemme",
  private: true,
  hidden: true,
  keyEnv: "HJEM_KEY",
  layout: "home",
  // Gangen er i bruk morgen og kveld, så skjermen er bare stille midt på natten
  quiet: { from: "23:30", to: "05:30" },
  slides: [
    { type: "weather", seconds: 0, place: HJEM.place, lat: HJEM.lat, lon: HJEM.lon },
    {
      type: "departures",
      seconds: 0,
      title: "Avganger",
      // Hvert minutt holder for minuttvisningen, og halverer kall og CPU hos Vercel
      refresh: 60,
      walkFrom: { lat: HJEM.lat, lon: HJEM.lon },
      // Gangtid fra døra, slik det faktisk tar (kartet regner kortere)
      boards: [
        { title: "T-bane fra Ensjø mot sentrum", stopId: "NSR:StopPlace:59762", modes: ["metro"], towards: SENTRUM_T, max: 3, walkMinutes: 20 },
        { title: "T-bane fra Hasle mot sentrum", stopId: "NSR:StopPlace:58191", modes: ["metro"], towards: SENTRUM_T, max: 3, walkMinutes: 15 },
        { title: "Buss fra Gladengveien", stopId: "NSR:StopPlace:6056", modes: ["bus"], max: 3, walkMinutes: 10 },
      ],
    },
    {
      type: "calendar",
      seconds: 0,
      title: "Kalender",
      days: 7,
      max: 14,
      // Kalendere leses sjelden: tolking av store ICS-filer koster CPU hos Vercel
      refresh: 15 * 60,
      calendars: [
        { name: "Meg", color: "#5f7a5c", env: "HJEM_KAL_MEG" },
        { name: "Felleskalender", color: "#3b5b7a", env: "HJEM_KAL_TEAM_GA" }, // het tidligere «Team GA»
        { name: "Barnehagen", color: "#b8643e", env: "HJEM_KAL_BARNEHAGEN" },
      ],
      // Høytider og offentlige fridager, regnet ut i appen (ingen lenke nødvendig)
      holidays: { name: "Høytider", color: "#b08a3e" },
    },
  ],
};
