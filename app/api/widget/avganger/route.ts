import { NextResponse } from "next/server";
import { HJEMMESKJERM } from "@/lib/hjem";
import { getDepartures } from "@/lib/sources/departures";
import type { DeparturesSlide } from "@/lib/types";

/**
 * Avganger for iPhone-widgeten «Hjemme».
 * Entur tar bare POST, og widgeten kan bare hente med GET, så denne siden henter for den.
 * Åpen uten nøkkel: den viser bare offentlige rutetider fra tre holdeplasser, ingen kalender eller annet privat.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const slide = HJEMMESKJERM.slides.find((s) => s.type === "departures") as DeparturesSlide;
  try {
    const data = await getDepartures(slide);
    const deps = data.boards.flatMap((b) =>
      b.departures
        .filter((d) => !d.cancelled)
        .map((d) => ({
          stop: b.stopName ?? b.title,
          what: d.mode === "bus" ? "Buss" : "T-bane",
          walk: b.walkMinutes ?? 0,
          line: d.line,
          dest: d.destination,
          at: d.expected,
        }))
    );
    deps.sort((a, b) => a.at.localeCompare(b.at));
    return NextResponse.json({ at: new Date().toISOString(), deps: deps.slice(0, 40) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
