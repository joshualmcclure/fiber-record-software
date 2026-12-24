import { guard } from "@/lib/guard";
import { formatFiberCounts } from "@/lib/fiberCounts";
import { splitterFeederLabel } from "@/lib/splitterPorts";
import { listLocations, listPoles, listSheaths, listSplitters } from "@/lib/queries";
import { xmlEscape } from "@/lib/xml";

export const dynamic = "force-dynamic";

function kmlColor(hex: string): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return "ffc6d63d";
  const r = clean.slice(0, 2);
  const g = clean.slice(2, 4);
  const b = clean.slice(4, 6);
  return `ff${b}${g}${r}`;
}

export async function GET(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  const [locations, poles, sheaths, splitters] = await Promise.all([
    listLocations(),
    listPoles(),
    listSheaths(),
    listSplitters(),
  ]);
  const locationById = new Map(locations.map((location) => [location.id, location]));
  const styles = sheaths
    .map(
      (sheath) => `    <Style id="sheath-${sheath.id}">
      <LineStyle><color>${kmlColor(sheath.overlay_color)}</color><width>4</width></LineStyle>
    </Style>`,
    )
    .join("\n");
  const poleMarks = poles
    .map(
      (pole) => `    <Placemark>
      <name>${xmlEscape(pole.pole_number)}</name>
      <description>${xmlEscape(`Pole ${pole.pole_number} · ${pole.owner} · ${pole.address}`)}</description>
      <Point><coordinates>${pole.longitude},${pole.latitude},0</coordinates></Point>
    </Placemark>`,
    )
    .join("\n");
  const placemarks = locations
    .map(
      (location) => `    <Placemark>
      <name>${xmlEscape(location.asset_id || location.name)}</name>
      <description>${xmlEscape(`${location.site_type} · ${location.name} · ${location.mount_type} · capacity ${location.capacity ?? "n/a"} · ${location.pole_number ? `Pole ${location.pole_number}` : location.address}`)}</description>
      <Point><coordinates>${location.longitude},${location.latitude},0</coordinates></Point>
    </Placemark>`,
    )
    .join("\n");
  const lines = sheaths
    .map(
      (sheath) => `    <Placemark>
      <name>${xmlEscape(sheath.cable_id)}</name>
      <description>${xmlEscape(`${sheath.name} · ${formatFiberCounts(sheath.fiber_counts?.length ? sheath.fiber_counts : [sheath.fiber_count])} · ${sheath.status}`)}</description>
      <styleUrl>#sheath-${sheath.id}</styleUrl>
      <LineString><coordinates>${sheath.route
        .map(([lat, lng]) => `${lng},${lat},0`)
        .join(" ")}</coordinates></LineString>
    </Placemark>`,
    )
    .join("\n");

  const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>Fiber Record Plant</name>
${styles}
    <Folder>
      <name>Poles</name>
${poleMarks}
    </Folder>
    <Folder>
      <name>Splice cases, cabinets, and sites</name>
${placemarks}
    </Folder>
    <Folder>
      <name>PON Splitters</name>
${splitters
  .map((splitter) => {
    const host = locationById.get(splitter.host_location_id);
    if (!host) return "";
    return `    <Placemark>
      <name>${xmlEscape(`${splitter.splitter_id} ${splitter.size}`)}</name>
      <description>${xmlEscape(`${splitter.size} PON splitter in ${splitter.host_location_name}${splitterFeederLabel(splitter) ? ` · ${splitterFeederLabel(splitter)}` : ""}${(splitter.port_labels ?? []).some(Boolean) ? ` · ${(splitter.port_labels ?? []).map((label, index) => (label ? `${index + 1}: ${label}` : "")).filter(Boolean).join("; ")}` : ""}`)}</description>
      <Point><coordinates>${host.longitude},${host.latitude},0</coordinates></Point>
    </Placemark>`;
  })
  .join("\n")}
    </Folder>
    <Folder>
      <name>Fiber routes</name>
${lines}
    </Folder>
  </Document>
</kml>
`;
  return new Response(kml, {
    headers: {
      "content-type": "application/vnd.google-earth.kml+xml; charset=utf-8",
      "content-disposition": 'attachment; filename="fiber-plant.kml"',
      "cache-control": "private, no-store",
    },
  });
}
