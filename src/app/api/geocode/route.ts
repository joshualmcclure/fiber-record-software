import { asText, badRequest, guard, json } from "@/lib/guard";
import { readJson } from "@/lib/validate";

export const dynamic = "force-dynamic";

const NOMINATIM_SEARCH = "https://nominatim.openstreetmap.org/search";
const USER_AGENT = "FiberRecord/0.1 (fiber plant records; https://fiber-record.apps.grok.bot)";
const MAX_QUERY = 240;
const MIN_INTERVAL_MS = 1100;

type NominatimHit = {
  lat?: string;
  lon?: string;
  display_name?: string;
};

export type GeocodeMatch = {
  latitude: number;
  longitude: number;
  label: string;
};

const cache = globalThis as unknown as { geocodeLastAt?: number; geocodeQueue?: Promise<void> };

async function waitForSlot(): Promise<void> {
  const previous = cache.geocodeQueue ?? Promise.resolve();
  let release: () => void = () => undefined;
  cache.geocodeQueue = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  const elapsed = Date.now() - (cache.geocodeLastAt ?? 0);
  if (elapsed < MIN_INTERVAL_MS) {
    await new Promise((resolve) => setTimeout(resolve, MIN_INTERVAL_MS - elapsed));
  }
  cache.geocodeLastAt = Date.now();
  release();
}

export async function POST(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  const body = await readJson(request);
  if (!body) return badRequest("Invalid JSON body");
  const query = asText(body.query, MAX_QUERY);
  if (query.length < 3) return badRequest("Enter a street address to look up");

  await waitForSlot();

  const url = new URL(NOMINATIM_SEARCH);
  url.searchParams.set("q", query);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "5");
  url.searchParams.set("addressdetails", "0");

  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": USER_AGENT,
      },
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
  } catch {
    return json({ error: "Address lookup is unavailable right now. Enter latitude and longitude instead." }, 502);
  }

  if (!response.ok) {
    return json({ error: "Address lookup failed. Try again or enter latitude and longitude." }, 502);
  }

  let hits: NominatimHit[] = [];
  try {
    const payload = (await response.json()) as unknown;
    if (Array.isArray(payload)) hits = payload as NominatimHit[];
  } catch {
    return json({ error: "Address lookup returned an unexpected response." }, 502);
  }

  const matches: GeocodeMatch[] = [];
  for (const hit of hits) {
    const latitude = Number(hit.lat);
    const longitude = Number(hit.lon);
    const label = typeof hit.display_name === "string" ? hit.display_name.trim() : "";
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !label) continue;
    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) continue;
    matches.push({ latitude, longitude, label });
  }

  if (matches.length === 0) {
    return json({ error: `No map location found for “${query}”. Check the address or enter latitude and longitude.` }, 404);
  }

  return json({
    query,
    matches,
    best: matches[0],
    multiple: matches.length > 1,
  });
}
