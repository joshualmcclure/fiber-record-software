import { parseCsv } from "@/lib/csv";
import { readXlsx, type SheetTable } from "@/lib/xlsx";
import {
  applyPanelTieToFiber,
  createFiber,
  createLocation,
  createPole,
  createSheath,
  createSplitter,
  fiberExceedsSheath,
  findLocationByName,
  findSheathByCableId,
  updateFiber,
  updateLocation,
  updatePole,
  updateSheath,
  updateSplitter,
  upsertPanel,
} from "@/lib/queries";
import { sql } from "@/lib/db";
import {
  parseFiberBody,
  parseLocationBody,
  parsePanelBody,
  parsePoleBody,
  parseSheathBody,
  parseSplitterBody,
} from "@/lib/validate";
import type { LatLng, Pole, Splitter } from "@/lib/types";

const MAX_ROWS = 500;
const MAX_GEOCODES = 25;

export type ImportResult = {
  created: number;
  updated: number;
  errors: string[];
};

type Row = Record<string, string>;

function headerKey(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function sheetKey(name: string): string {
  return headerKey(name);
}

function tableRows(rows: string[][]): Row[] {
  if (rows.length < 2) return [];
  const headers = rows[0].map(headerKey);
  return rows.slice(1).map((row) => {
    const record: Row = {};
    headers.forEach((header, index) => {
      if (header) record[header] = (row[index] ?? "").trim();
    });
    return record;
  }).filter((row) => Object.values(row).some(Boolean));
}

function cell(row: Row, ...names: string[]): string {
  for (const name of names) {
    const value = row[headerKey(name)];
    if (value) return value;
  }
  return "";
}

function fiberCounts(value: string): number[] {
  return value
    .split(/[+,&/]| and /i)
    .map((part) => Number(part.replace(/[^0-9]/g, "")))
    .filter((count) => Number.isInteger(count) && count > 0);
}

function parseRoute(value: string): LatLng[] {
  if (!value) return [];
  return value.split(";").map((part) => {
    const [lat, lng] = part.split(",").map((item) => Number(item.trim()));
    return [lat, lng] as LatLng;
  }).filter((point) => Number.isFinite(point[0]) && Number.isFinite(point[1]));
}

function portLabels(value: string): string[] {
  if (!value) return [];
  return value.split(";").map((part) => part.replace(/^\s*\d+\s*:\s*/, "").trim());
}

async function findPoleByNumber(poleNumber: string): Promise<Pole | null> {
  const rows = await sql<Pole>("select * from poles where lower(pole_number) = lower($1) limit 1", [poleNumber]);
  return rows[0] ?? null;
}

async function findSplitterByCode(splitterId: string): Promise<Splitter | null> {
  const rows = await sql<Splitter>("select * from splitters where lower(splitter_id) = lower($1) limit 1", [splitterId]);
  return rows[0] ?? null;
}

async function findPanel(locationId: number, rack: string, panel: string): Promise<{ id: number } | null> {
  const rows = await sql<{ id: number }>(
    "select id from patch_panels where location_id = $1 and rack = $2 and panel = $3 limit 1",
    [locationId, rack, panel],
  );
  return rows[0] ?? null;
}

async function findFiberForImport(circuitId: string, locationId: number, rack: string, panel: string, patch: string): Promise<number | null> {
  if (circuitId) {
    const byCircuit = await sql<{ id: number }>(
      "select id from fiber_records where lower(circuit_id) = lower($1) order by id limit 1",
      [circuitId],
    );
    if (byCircuit[0]) return byCircuit[0].id;
  }
  const byPort = await sql<{ id: number }>(
    `select id from fiber_records
     where origin_location_id = $1 and origin_rack = $2 and origin_panel = $3 and origin_patch = $4
     order by id limit 1`,
    [locationId, rack, panel, patch],
  );
  return byPort[0]?.id ?? null;
}

async function geocodeAddress(address: string, budget: { left: number }): Promise<{ latitude: number; longitude: number } | null> {
  if (!address || budget.left <= 0) return null;
  budget.left -= 1;
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", address);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "1");
  const response = await fetch(url, {
    headers: {
      "user-agent": "FiberRecord/0.1 (fiber plant records; https://fiber-record.apps.grok.bot)",
      accept: "application/json",
    },
  });
  if (!response.ok) return null;
  const hits = (await response.json()) as { lat?: string; lon?: string }[];
  const latitude = Number(hits[0]?.lat);
  const longitude = Number(hits[0]?.lon);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return { latitude, longitude };
}

async function coordinates(row: Row, budget: { left: number }): Promise<{ latitude: number; longitude: number } | { error: string }> {
  const latitude = cell(row, "latitude", "lat");
  const longitude = cell(row, "longitude", "lng", "lon");
  if (latitude && longitude) return { latitude: Number(latitude), longitude: Number(longitude) };
  const address = cell(row, "address", "street_address");
  const found = await geocodeAddress(address, budget);
  if (found) return found;
  return { error: "Latitude and longitude, or a street address that can be looked up, are required" };
}

function workbookSheets(filename: string, bytes: Uint8Array): SheetTable[] {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".csv")) {
    return [{ name: "Fiber Records", rows: parseCsv(new TextDecoder().decode(bytes)) }];
  }
  if (!lower.endsWith(".xlsx")) throw new Error("Use an Excel .xlsx workbook or a .csv file");
  return readXlsx(bytes);
}

function pickSheet(sheets: SheetTable[], ...names: string[]): Row[] {
  const wanted = new Set(names.map(sheetKey));
  const sheet = sheets.find((item) => wanted.has(sheetKey(item.name)));
  return sheet ? tableRows(sheet.rows) : [];
}

export async function importSpreadsheet(filename: string, bytes: Uint8Array): Promise<ImportResult> {
  const sheets = workbookSheets(filename, bytes);
  const result: ImportResult = { created: 0, updated: 0, errors: [] };
  const budget = { left: MAX_GEOCODES };

  const single = sheets.length === 1 ? tableRows(sheets[0].rows) : [];
  const kindRows = single.filter((row) => cell(row, "kind"));
  const poles = kindRows.length ? kindRows.filter((row) => /pole/i.test(cell(row, "kind"))) : pickSheet(sheets, "Poles", "Pole");
  const locations = kindRows.length
    ? kindRows.filter((row) => /location|site|splice|cabinet|building|pop|office/i.test(cell(row, "kind")) && !/panel|splitter|fiber/i.test(cell(row, "kind")))
    : pickSheet(sheets, "Locations", "Sites", "Location");
  const panels = kindRows.length
    ? kindRows.filter((row) => /panel/i.test(cell(row, "kind")))
    : pickSheet(sheets, "Patch Panels", "Panels", "Panel");
  const splitters = kindRows.length
    ? kindRows.filter((row) => /splitter/i.test(cell(row, "kind")))
    : pickSheet(sheets, "PON Splitters", "Splitters", "Splitter");
  const routes = kindRows.length
    ? kindRows.filter((row) => /route|sheath|cable/i.test(cell(row, "kind")))
    : pickSheet(sheets, "Routes", "Sheaths", "Cables");
  const fibers = kindRows.length
    ? kindRows.filter((row) => /fiber/i.test(cell(row, "kind")))
    : pickSheet(sheets, "Fiber Records", "Fibers", "Fiber");

  const groups = [
    ["Poles", poles],
    ["Locations", locations],
    ["Patch Panels", panels],
    ["Routes", routes],
    ["PON Splitters", splitters],
    ["Fiber Records", fibers],
  ] as const;
  if (groups.every(([, rows]) => rows.length === 0)) {
    throw new Error("No import rows found. Use the Excel template sheets, or a sheet with the template column names.");
  }
  for (const [label, rows] of groups) {
    if (rows.length > MAX_ROWS) throw new Error(`${label} import is limited to ${MAX_ROWS} rows`);
  }

  for (const [index, row] of poles.entries()) {
    const point = await coordinates(row, budget);
    if ("error" in point) {
      result.errors.push(`Poles row ${index + 2}: ${point.error}`);
      continue;
    }
    const parsed = parsePoleBody({
      pole_number: cell(row, "pole_number", "pole", "name"),
      latitude: point.latitude,
      longitude: point.longitude,
      address: cell(row, "address"),
      owner: cell(row, "owner"),
      pole_class: cell(row, "pole_class", "class"),
      notes: cell(row, "notes"),
    });
    if ("error" in parsed) {
      result.errors.push(`Poles row ${index + 2}: ${parsed.error}`);
      continue;
    }
    const existing = await findPoleByNumber(parsed.value.pole_number);
    if (existing) {
      await updatePole(existing.id, parsed.value);
      result.updated += 1;
    } else {
      await createPole(parsed.value);
      result.created += 1;
    }
  }

  for (const [index, row] of locations.entries()) {
    const point = await coordinates(row, budget);
    if ("error" in point) {
      result.errors.push(`Locations row ${index + 2}: ${point.error}`);
      continue;
    }
    const poleNumber = cell(row, "pole_number", "pole");
    const pole = poleNumber ? await findPoleByNumber(poleNumber) : null;
    if (poleNumber && !pole) {
      result.errors.push(`Locations row ${index + 2}: pole "${poleNumber}" was not found`);
      continue;
    }
    const parsed = parseLocationBody({
      name: cell(row, "name", "location", "site"),
      site_type: cell(row, "site_type", "type") || "Building",
      address: cell(row, "address"),
      latitude: point.latitude,
      longitude: point.longitude,
      notes: cell(row, "notes", "description"),
      asset_id: cell(row, "asset_id"),
      mount_type: cell(row, "mount_type", "mount"),
      pole_id: pole?.id ?? null,
      capacity: cell(row, "capacity"),
      splitter_slots: cell(row, "splitter_slots"),
    });
    if ("error" in parsed) {
      result.errors.push(`Locations row ${index + 2}: ${parsed.error}`);
      continue;
    }
    const existing = await findLocationByName(parsed.value.name);
    if (existing) {
      await updateLocation(existing.id, parsed.value);
      result.updated += 1;
    } else {
      await createLocation(parsed.value);
      result.created += 1;
    }
  }

  for (const [index, row] of panels.entries()) {
    const locationName = cell(row, "location", "location_name", "host_location", "site");
    const location = locationName ? await findLocationByName(locationName) : null;
    if (!location) {
      result.errors.push(`Patch Panels row ${index + 2}: location "${locationName}" was not found`);
      continue;
    }
    const parsed = parsePanelBody({
      location_id: location.id,
      rack: cell(row, "rack"),
      panel: cell(row, "panel"),
      port_count: cell(row, "port_count", "ports", "panel_size", "capacity") || "24",
      connector_type: cell(row, "connector_type", "connector") || "LC/UPC",
      notes: cell(row, "notes", "panel_description", "description"),
      fiber_destination: cell(row, "z_location", "fiber_destination"),
    });
    if ("error" in parsed) {
      result.errors.push(`Patch Panels row ${index + 2}: ${parsed.error}`);
      continue;
    }
    const existingPanel = await findPanel(parsed.value.location_id, parsed.value.rack, parsed.value.panel);
    await upsertPanel(parsed.value);
    if (existingPanel) result.updated += 1;
    else result.created += 1;
  }

  for (const [index, row] of routes.entries()) {
    const fromName = cell(row, "from_location", "from");
    const toName = cell(row, "to_location", "to");
    const from = fromName ? await findLocationByName(fromName) : null;
    const to = toName ? await findLocationByName(toName) : null;
    if (fromName && !from) {
      result.errors.push(`Routes row ${index + 2}: from location "${fromName}" was not found`);
      continue;
    }
    if (toName && !to) {
      result.errors.push(`Routes row ${index + 2}: to location "${toName}" was not found`);
      continue;
    }
    let route = parseRoute(cell(row, "route", "route_points"));
    if (route.length < 2 && from && to) {
      route = [
        [from.latitude, from.longitude],
        [to.latitude, to.longitude],
      ];
    }
    const counts = fiberCounts(cell(row, "fiber_counts", "fiber_count", "count"));
    const poleIds: number[] = [];
    for (const poleNumber of cell(row, "pole_numbers", "poles").split(/[,;]/).map((item) => item.trim()).filter(Boolean)) {
      const pole = await findPoleByNumber(poleNumber);
      if (!pole) {
        result.errors.push(`Routes row ${index + 2}: pole "${poleNumber}" was not found`);
        poleIds.length = 0;
        break;
      }
      poleIds.push(pole.id);
    }
    if (cell(row, "pole_numbers", "poles") && poleIds.length === 0) continue;
    const parsed = parseSheathBody({
      cable_id: cell(row, "cable_id", "sheath_id", "cable"),
      name: cell(row, "name") || cell(row, "cable_id", "sheath_id", "cable"),
      fiber_count: counts[0] ?? 24,
      fiber_counts: counts.length ? counts : [24],
      cable_type: cell(row, "cable_type") || "SMF OS2",
      status: cell(row, "status") || "Active",
      overlay_color: cell(row, "overlay_color", "color") || "#3dd6c6",
      from_location_id: from?.id ?? null,
      to_location_id: to?.id ?? null,
      route,
      pole_ids: poleIds,
      notes: cell(row, "notes"),
    });
    if ("error" in parsed) {
      result.errors.push(`Routes row ${index + 2}: ${parsed.error}`);
      continue;
    }
    const existing = await findSheathByCableId(parsed.value.cable_id);
    if (existing) {
      await updateSheath(existing.id, parsed.value);
      result.updated += 1;
    } else {
      await createSheath(parsed.value);
      result.created += 1;
    }
  }

  for (const [index, row] of splitters.entries()) {
    const hostName = cell(row, "host_location", "location", "site");
    const host = hostName ? await findLocationByName(hostName) : null;
    if (!host) {
      result.errors.push(`PON Splitters row ${index + 2}: host location "${hostName}" was not found`);
      continue;
    }
    const feederCable = cell(row, "feeder_cable", "feeder_cable_id", "cable_id");
    const feeder = feederCable ? await findSheathByCableId(feederCable) : null;
    if (feederCable && !feeder) {
      result.errors.push(`PON Splitters row ${index + 2}: feeder cable "${feederCable}" was not found`);
      continue;
    }
    const feedName = cell(row, "feed_from", "feeds_from");
    const feed = feedName ? await findLocationByName(feedName) : null;
    const parsed = parseSplitterBody({
      splitter_id: cell(row, "splitter_id", "name"),
      name: cell(row, "name", "splitter_name"),
      size: cell(row, "size", "splitter_size") || "1x32",
      host_location_id: host.id,
      rack: cell(row, "rack"),
      panel: cell(row, "panel", "feeder_panel", "feeder_panel_number"),
      slot: cell(row, "slot", "patch_panel_position"),
      feeder_sheath_id: feeder?.id ?? null,
      feeder_fiber_number: cell(row, "feeder_fiber", "feeder_fiber_number"),
      feed_from_location_id: feed?.id ?? null,
      feed_from_custom: feed ? "" : feedName,
      calix_shelf: cell(row, "calix_shelf"),
      calix_card: cell(row, "calix_card"),
      calix_port: cell(row, "calix_port"),
      port_labels: portLabels(cell(row, "port_labels")),
      notes: cell(row, "notes"),
    });
    if ("error" in parsed) {
      result.errors.push(`PON Splitters row ${index + 2}: ${parsed.error}`);
      continue;
    }
    const existing = await findSplitterByCode(parsed.value.splitter_id);
    if (existing) {
      await updateSplitter(existing.id, parsed.value);
      result.updated += 1;
    } else {
      await createSplitter(parsed.value);
      result.created += 1;
    }
  }

  for (const [index, row] of fibers.entries()) {
    const originName = cell(row, "origin_location", "location");
    const origin = originName ? await findLocationByName(originName) : null;
    if (!origin) {
      result.errors.push(`Fiber Records row ${index + 2}: origin location "${originName}" was not found`);
      continue;
    }
    const termName = cell(row, "term_location", "termination_location");
    const term = termName ? await findLocationByName(termName) : null;
    if (termName && !term) {
      result.errors.push(`Fiber Records row ${index + 2}: termination location "${termName}" was not found`);
      continue;
    }
    const cable = cell(row, "sheath_id", "cable_id", "cable");
    const sheath = cable ? await findSheathByCableId(cable) : null;
    if (cable && !sheath) {
      result.errors.push(`Fiber Records row ${index + 2}: sheath "${cable}" was not found`);
      continue;
    }
    const parsed = parseFiberBody({
      circuit_id: cell(row, "circuit_id", "circuit"),
      customer_id: cell(row, "customer_id", "customer"),
      fiber_type: cell(row, "fiber_type") || "SMF OS2",
      connector_type: cell(row, "connector_type", "connector") || "LC/UPC",
      status: cell(row, "status") || "Spare",
      notes: cell(row, "notes"),
      origin_location_id: origin.id,
      origin_rack: cell(row, "origin_rack", "rack"),
      origin_panel: cell(row, "origin_panel", "panel"),
      origin_patch: cell(row, "origin_patch", "patch", "position"),
      sheath_id: sheath?.id ?? null,
      sheath_fiber_number: cell(row, "sheath_fiber_number", "fiber_number"),
      term_location_id: term?.id ?? null,
      term_rack: cell(row, "term_rack"),
      term_panel: cell(row, "term_panel"),
      term_patch: cell(row, "term_patch"),
      term_sheath_fiber_number: cell(row, "term_sheath_fiber_number"),
    });
    if ("error" in parsed) {
      result.errors.push(`Fiber Records row ${index + 2}: ${parsed.error}`);
      continue;
    }
    const tied = await applyPanelTieToFiber(parsed.value);
    if ("error" in tied) {
      result.errors.push(`Fiber Records row ${index + 2}: ${tied.error}`);
      continue;
    }
    const sizeError = await fiberExceedsSheath(tied.sheath_id, tied.sheath_fiber_number);
    if (sizeError) {
      result.errors.push(`Fiber Records row ${index + 2}: ${sizeError}`);
      continue;
    }
    const id = Number(cell(row, "id"));
    const existingId = Number.isInteger(id) && id > 0
      ? id
      : await findFiberForImport(tied.circuit_id, tied.origin_location_id, tied.origin_rack, tied.origin_panel, tied.origin_patch);
    try {
      if (existingId) {
        const saved = await updateFiber(existingId, tied);
        if (!saved) {
          result.errors.push(`Fiber Records row ${index + 2}: record ${existingId} was not found`);
          continue;
        }
        result.updated += 1;
      } else {
        await createFiber(tied);
        result.created += 1;
      }
    } catch {
      result.errors.push(`Fiber Records row ${index + 2}: could not save the record`);
    }
  }

  return result;
}

export function excelTemplateSheets(): SheetTable[] {
  return [
    {
      name: "Instructions",
      rows: [
        ["How to import"],
        ["Fill one sheet per record type. Keep the header row."],
        ["Locations and poles need latitude and longitude, or a street address."],
        ["Routes need a cable ID. If route points are blank, the route is drawn between the from and to locations."],
        ["Patch panel Z location is the far-end site or path."],
        ["Re-importing the same pole number, location name, cable ID, splitter ID, panel, or fiber circuit ID updates that record."],
        ["Delete any sample rows you do not want before importing."],
      ],
    },
    {
      name: "Locations",
      rows: [
        ["name", "site_type", "address", "latitude", "longitude", "asset_id", "mount_type", "pole_number", "capacity", "splitter_slots", "notes"],
        ["Example Cabinet", "Fiber Cabinet", "100 Main St", "47.6062", "-122.3321", "FDH-99", "Pad", "", "144", "4", "Delete this example row"],
      ],
    },
    {
      name: "Poles",
      rows: [
        ["pole_number", "address", "latitude", "longitude", "owner", "pole_class", "notes"],
        ["P-900", "100 Main St", "47.6062", "-122.3321", "City", "3", "Delete this example row"],
      ],
    },
    {
      name: "Patch Panels",
      rows: [
        ["location", "rack", "panel", "port_count", "connector_type", "panel_description", "z_location"],
        ["Example Cabinet", "A1", "P1", "24", "LC/UPC", "Cabinet panel", "City Hall"],
      ],
    },
    {
      name: "Routes",
      rows: [
        ["cable_id", "name", "fiber_counts", "cable_type", "status", "from_location", "to_location", "route", "pole_numbers", "notes"],
        ["CAB-900", "Example route", "24", "SMF OS2", "Active", "Example Cabinet", "Example Cabinet", "", "", "Delete this example row"],
      ],
    },
    {
      name: "PON Splitters",
      rows: [
        ["splitter_id", "name", "size", "host_location", "rack", "feeder_panel_number", "patch_panel_position", "feed_from", "calix_shelf", "calix_card", "calix_port", "port_labels", "notes"],
        ["SPL-900", "Example splitter", "1x8", "Example Cabinet", "A1", "P1", "1", "", "", "", "", "1: Customer A", "Delete this example row"],
      ],
    },
    {
      name: "Fiber Records",
      rows: [
        ["circuit_id", "customer_id", "fiber_type", "connector_type", "status", "origin_location", "origin_rack", "origin_panel", "origin_patch", "sheath_id", "sheath_fiber_number", "term_location", "term_rack", "term_panel", "term_patch", "notes"],
        ["CKT-900", "Example customer", "SMF OS2", "LC/UPC", "Spare", "Example Cabinet", "A1", "P1", "1", "CAB-900", "1", "", "", "", "", "Delete this example row"],
      ],
    },
  ];
}
