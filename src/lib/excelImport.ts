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
  listPanels,
  savePortJumper,
  validateJumper,
  getFiber,
  getLocation,
  getPanel,
  getPole,
  getSheath,
  getSplitter,
  updateFiber,
  updateLocation,
  updatePanel,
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
  unchanged: number;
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

function rowId(row: Row): number | null {
  const id = Number(cell(row, "id"));
  return Number.isInteger(id) && id > 0 ? id : null;
}

function keepText(next: string, current: string | null | undefined): string {
  return next || current || "";
}

function keepNumber(next: string, current: number | null | undefined): number | null {
  if (!next) return current ?? null;
  const value = Number(next);
  return Number.isFinite(value) ? value : current ?? null;
}

function sameValue(left: unknown, right: unknown): boolean {
  return String(left ?? "") === String(right ?? "");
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
  const result: ImportResult = { created: 0, updated: 0, unchanged: 0, errors: [] };
  const budget = { left: MAX_GEOCODES };

  const single = sheets.length === 1 ? tableRows(sheets[0].rows) : [];
  const kindRows = single.filter((row) => cell(row, "kind"));
  const kindOf = (row: Row) => cell(row, "kind").toLowerCase().replace(/[\s-]+/g, "_");
  const poles = kindRows.length ? kindRows.filter((row) => kindOf(row) === "pole") : pickSheet(sheets, "Poles", "Pole");
  const locations = kindRows.length
    ? kindRows.filter((row) => ["location", "site", "splice_case", "fiber_cabinet", "building", "pop", "central_office"].includes(kindOf(row)))
    : pickSheet(sheets, "Locations", "Sites", "Location");
  const panels = kindRows.length
    ? kindRows.filter((row) => kindOf(row) === "patch_panel" || kindOf(row) === "panel")
    : pickSheet(sheets, "Patch Panels", "Panels", "Panel");
  const splitters = kindRows.length
    ? kindRows.filter((row) => kindOf(row) === "splitter" || kindOf(row) === "pon_splitter")
    : pickSheet(sheets, "PON Splitters", "Splitters", "Splitter");
  const jumpers = kindRows.length
    ? kindRows.filter((row) => kindOf(row) === "port_jumper" || kindOf(row) === "jumper")
    : [];
  const routes = kindRows.length
    ? kindRows.filter((row) => ["route", "sheath", "cable"].includes(kindOf(row)))
    : pickSheet(sheets, "Routes", "Sheaths", "Cables");
  const fibers = kindRows.length
    ? kindRows.filter((row) => ["fiber", "fiber_record", "fiber_records"].includes(kindOf(row)))
    : pickSheet(sheets, "Fiber Records", "Fibers", "Fiber");

  const groups = [
    ["Poles", poles],
    ["Locations", locations],
    ["Patch Panels", panels],
    ["Routes", routes],
    ["PON Splitters", splitters],
    ["Jumpers", jumpers],
    ["Fiber Records", fibers],
  ] as const;
  if (groups.every(([, rows]) => rows.length === 0)) {
    throw new Error("No import rows found. Use the Excel template sheets, or a sheet with the template column names.");
  }
  for (const [label, rows] of groups) {
    if (rows.length > MAX_ROWS) throw new Error(`${label} import is limited to ${MAX_ROWS} rows`);
  }

  for (const [index, row] of poles.entries()) {
    const poleNumber = cell(row, "pole_number", "pole", "name");
    const existing = (rowId(row) ? await getPole(rowId(row)!) : null) ?? (poleNumber ? await findPoleByNumber(poleNumber).then((pole) => pole ? getPole(pole.id) : null) : null);
    const point = existing && !cell(row, "latitude", "lat") && !cell(row, "longitude", "lng", "lon") && !cell(row, "address", "street_address")
      ? { latitude: existing.latitude, longitude: existing.longitude }
      : await coordinates(row, budget);
    if ("error" in point) {
      result.errors.push(`Poles row ${index + 2}: ${point.error}`);
      continue;
    }
    const parsed = parsePoleBody({
      pole_number: poleNumber || existing?.pole_number || "",
      latitude: point.latitude,
      longitude: point.longitude,
      address: keepText(cell(row, "address"), existing?.address),
      owner: keepText(cell(row, "owner"), existing?.owner),
      pole_class: keepText(cell(row, "pole_class", "class"), existing?.pole_class),
      notes: keepText(cell(row, "notes"), existing?.notes),
    });
    if ("error" in parsed) {
      result.errors.push(`Poles row ${index + 2}: ${parsed.error}`);
      continue;
    }
    if (existing) {
      const changed = !sameValue(existing.pole_number, parsed.value.pole_number)
        || !sameValue(existing.latitude, parsed.value.latitude)
        || !sameValue(existing.longitude, parsed.value.longitude)
        || !sameValue(existing.address, parsed.value.address)
        || !sameValue(existing.owner, parsed.value.owner)
        || !sameValue(existing.pole_class, parsed.value.pole_class)
        || !sameValue(existing.notes, parsed.value.notes);
      if (!changed) {
        result.unchanged += 1;
        continue;
      }
      await updatePole(existing.id, parsed.value);
      result.updated += 1;
    } else {
      await createPole(parsed.value);
      result.created += 1;
    }
  }

  for (const [index, row] of locations.entries()) {
    const locationName = cell(row, "name", "location", "site");
    const existing = (rowId(row) ? await getLocation(rowId(row)!) : null)
      ?? (locationName ? await findLocationByName(locationName) : null);
    const point = existing && !cell(row, "latitude", "lat") && !cell(row, "longitude", "lng", "lon") && !cell(row, "address", "street_address")
      ? { latitude: existing.latitude, longitude: existing.longitude }
      : await coordinates(row, budget);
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
      name: locationName || existing?.name || "",
      site_type: cell(row, "site_type", "type") || existing?.site_type || "Building",
      address: keepText(cell(row, "address"), existing?.address),
      latitude: point.latitude,
      longitude: point.longitude,
      notes: keepText(cell(row, "notes", "description"), existing?.notes),
      asset_id: keepText(cell(row, "asset_id"), existing?.asset_id),
      mount_type: keepText(cell(row, "mount_type", "mount"), existing?.mount_type),
      pole_id: pole ? pole.id : poleNumber ? null : existing?.pole_id ?? null,
      capacity: keepNumber(cell(row, "capacity"), existing?.capacity),
      splitter_slots: keepNumber(cell(row, "splitter_slots"), existing?.splitter_slots),
    });
    if ("error" in parsed) {
      result.errors.push(`Locations row ${index + 2}: ${parsed.error}`);
      continue;
    }
    if (existing) {
      const changed = !sameValue(existing.name, parsed.value.name)
        || !sameValue(existing.site_type, parsed.value.site_type)
        || !sameValue(existing.address, parsed.value.address)
        || !sameValue(existing.latitude, parsed.value.latitude)
        || !sameValue(existing.longitude, parsed.value.longitude)
        || !sameValue(existing.notes, parsed.value.notes)
        || !sameValue(existing.asset_id, parsed.value.asset_id)
        || !sameValue(existing.mount_type, parsed.value.mount_type)
        || !sameValue(existing.pole_id, parsed.value.pole_id)
        || !sameValue(existing.capacity, parsed.value.capacity)
        || !sameValue(existing.splitter_slots, parsed.value.splitter_slots);
      if (!changed) {
        result.unchanged += 1;
        continue;
      }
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
    const rack = cell(row, "rack");
    const panelName = cell(row, "panel");
    const existingPanel = (rowId(row) ? await getPanel(rowId(row)!) : null)
      ?? (rack && panelName ? await findPanel(location.id, rack, panelName).then((panel) => panel ? getPanel(panel.id) : null) : null);
    const parsed = parsePanelBody({
      location_id: location.id,
      rack: rack || existingPanel?.rack || "",
      panel: panelName || existingPanel?.panel || "",
      port_count: cell(row, "port_count", "ports", "panel_size", "capacity") || existingPanel?.port_count || "24",
      connector_type: cell(row, "connector_type", "connector") || existingPanel?.connector_type || "LC/UPC",
      notes: keepText(cell(row, "notes", "panel_description", "description"), existingPanel?.notes),
      fiber_destination: keepText(cell(row, "z_location", "fiber_destination"), existingPanel?.fiber_destination),
    });
    if ("error" in parsed) {
      result.errors.push(`Patch Panels row ${index + 2}: ${parsed.error}`);
      continue;
    }
    if (existingPanel) {
      const changed = !sameValue(existingPanel.location_id, parsed.value.location_id)
        || !sameValue(existingPanel.rack, parsed.value.rack)
        || !sameValue(existingPanel.panel, parsed.value.panel)
        || !sameValue(existingPanel.port_count, parsed.value.port_count)
        || !sameValue(existingPanel.connector_type, parsed.value.connector_type)
        || !sameValue(existingPanel.notes, parsed.value.notes)
        || !sameValue(existingPanel.fiber_destination, parsed.value.fiber_destination);
      if (!changed) {
        result.unchanged += 1;
        continue;
      }
      await updatePanel(existingPanel.id, parsed.value);
      result.updated += 1;
    } else {
      await upsertPanel(parsed.value);
      result.created += 1;
    }
  }

  for (const [index, row] of jumpers.entries()) {
    const locationName = cell(row, "host_location", "location");
    const location = locationName ? await findLocationByName(locationName) : null;
    const panelsHere = location ? (await listPanels()).filter((panel) => panel.location_id === location.id) : [];
    const panelA = panelsHere.find((panel) => panel.rack === cell(row, "rack") && panel.panel === cell(row, "panel"));
    const far = cell(row, "notes").split("↔")[1]?.trim() ?? "";
    const farMatch = /^(\S+)\/(\S+)\s+Port\s+(\d+)/.exec(far);
    const panelB = farMatch ? panelsHere.find((panel) => panel.rack === farMatch[1] && panel.panel === farMatch[2]) : null;
    if (!panelA || !panelB || !farMatch) {
      result.errors.push(`Jumpers row ${index + 2}: both jumper ports were not found`);
      continue;
    }
    const input = {
      a_panel_id: panelA.id,
      a_port: Number(cell(row, "slot")),
      b_panel_id: panelB.id,
      b_port: Number(farMatch[3]),
      connector_type: cell(row, "connector_type"),
      length_feet: cell(row, "capacity") ? Number(cell(row, "capacity")) : null,
      notes: cell(row, "notes"),
      keep_label: cell(row, "fiber_destination", "path_label") || undefined,
      replace: true,
    };
    const problem = await validateJumper(input);
    if (problem) {
      result.errors.push(`Jumpers row ${index + 2}: ${problem}`);
      continue;
    }
    await savePortJumper(input);
    result.created += 1;
  }

  for (const [index, row] of routes.entries()) {
    const cableId = cell(row, "cable_id", "sheath_id", "cable");
    const existing = (rowId(row) ? await getSheath(rowId(row)!) : null)
      ?? (cableId ? await findSheathByCableId(cableId) : null);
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
    if (route.length < 2 && existing?.route?.length) route = existing.route;
    if (route.length < 2 && from && to) {
      route = [
        [from.latitude, from.longitude],
        [to.latitude, to.longitude],
      ];
    }
    const counts = fiberCounts(cell(row, "fiber_counts", "fiber_count", "count"));
    const poleIds: number[] = [];
    const poleText = cell(row, "pole_numbers", "poles");
    for (const poleNumber of poleText.split(/[,;]/).map((item) => item.trim()).filter(Boolean)) {
      const pole = await findPoleByNumber(poleNumber);
      if (!pole) {
        result.errors.push(`Routes row ${index + 2}: pole "${poleNumber}" was not found`);
        poleIds.length = 0;
        break;
      }
      poleIds.push(pole.id);
    }
    if (poleText && poleIds.length === 0) continue;
    const parsed = parseSheathBody({
      cable_id: cableId || existing?.cable_id || "",
      name: cell(row, "name") || existing?.name || cableId,
      fiber_count: counts[0] ?? existing?.fiber_count ?? 24,
      fiber_counts: counts.length ? counts : existing?.fiber_counts?.length ? existing.fiber_counts : [24],
      cable_type: cell(row, "cable_type") || existing?.cable_type || "SMF OS2",
      status: cell(row, "status") || existing?.status || "Active",
      overlay_color: cell(row, "overlay_color", "color") || existing?.overlay_color || "#3dd6c6",
      from_location_id: from?.id ?? (fromName ? null : existing?.from_location_id ?? null),
      to_location_id: to?.id ?? (toName ? null : existing?.to_location_id ?? null),
      route,
      pole_ids: poleText ? poleIds : existing?.pole_ids ?? [],
      notes: keepText(cell(row, "notes"), existing?.notes),
    });
    if ("error" in parsed) {
      result.errors.push(`Routes row ${index + 2}: ${parsed.error}`);
      continue;
    }
    if (existing) {
      const changed = !sameValue(existing.cable_id, parsed.value.cable_id)
        || !sameValue(existing.name, parsed.value.name)
        || !sameValue(existing.fiber_count, parsed.value.fiber_count)
        || JSON.stringify(existing.fiber_counts ?? []) !== JSON.stringify(parsed.value.fiber_counts)
        || !sameValue(existing.cable_type, parsed.value.cable_type)
        || !sameValue(existing.status, parsed.value.status)
        || !sameValue(existing.overlay_color, parsed.value.overlay_color)
        || !sameValue(existing.from_location_id, parsed.value.from_location_id)
        || !sameValue(existing.to_location_id, parsed.value.to_location_id)
        || JSON.stringify(existing.route ?? []) !== JSON.stringify(parsed.value.route)
        || JSON.stringify(existing.pole_ids ?? []) !== JSON.stringify(parsed.value.pole_ids)
        || !sameValue(existing.notes, parsed.value.notes);
      if (!changed) {
        result.unchanged += 1;
        continue;
      }
      await updateSheath(existing.id, parsed.value);
      result.updated += 1;
    } else {
      await createSheath(parsed.value);
      result.created += 1;
    }
  }

  for (const [index, row] of splitters.entries()) {
    const splitterCode = cell(row, "splitter_id", "asset_id", "name");
    const existing = (rowId(row) ? await getSplitter(rowId(row)!) : null)
      ?? (splitterCode ? await findSplitterByCode(splitterCode).then((splitter) => splitter ? getSplitter(splitter.id) : null) : null);
    const hostName = cell(row, "host_location", "location", "site");
    const host = hostName ? await findLocationByName(hostName) : null;
    if (hostName && !host) {
      result.errors.push(`PON Splitters row ${index + 2}: host location "${hostName}" was not found`);
      continue;
    }
    if (!host && !existing) {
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
    const labels = cell(row, "port_labels");
    const parsed = parseSplitterBody({
      splitter_id: splitterCode || existing?.splitter_id || "",
      name: (() => {
        const sheetName = cell(row, "splitter_name") || cell(row, "name");
        if (sheetName && sheetName !== splitterCode) return sheetName;
        return existing?.name || sheetName || "";
      })(),
      size: cell(row, "size", "splitter_size") || existing?.size || "1x32",
      host_location_id: host?.id ?? existing?.host_location_id,
      rack: keepText(cell(row, "rack"), existing?.rack),
      panel: keepText(cell(row, "panel", "feeder_panel", "feeder_panel_number"), existing?.panel),
      slot: keepText(cell(row, "slot", "patch_panel_position"), existing?.slot),
      feeder_sheath_id: feeder?.id ?? (feederCable ? null : existing?.feeder_sheath_id ?? null),
      feeder_fiber_number: keepNumber(cell(row, "feeder_fiber", "feeder_fiber_number"), existing?.feeder_fiber_number),
      feed_from_location_id: feed?.id ?? (feedName ? null : existing?.feed_from_location_id ?? null),
      feed_from_custom: feed ? "" : feedName || existing?.feed_from_custom || "",
      calix_shelf: keepText(cell(row, "calix_shelf"), existing?.calix_shelf),
      calix_card: keepText(cell(row, "calix_card"), existing?.calix_card),
      calix_port: keepText(cell(row, "calix_port"), existing?.calix_port),
      port_labels: labels ? portLabels(labels) : existing?.port_labels ?? [],
      notes: keepText(cell(row, "notes"), existing?.notes),
    });
    if ("error" in parsed) {
      result.errors.push(`PON Splitters row ${index + 2}: ${parsed.error}`);
      continue;
    }
    if (existing) {
      const changed = !sameValue(existing.splitter_id, parsed.value.splitter_id)
        || !sameValue(existing.name, parsed.value.name)
        || !sameValue(existing.size, parsed.value.size)
        || !sameValue(existing.host_location_id, parsed.value.host_location_id)
        || !sameValue(existing.rack, parsed.value.rack)
        || !sameValue(existing.panel, parsed.value.panel)
        || !sameValue(existing.slot, parsed.value.slot)
        || !sameValue(existing.feeder_sheath_id, parsed.value.feeder_sheath_id)
        || !sameValue(existing.feeder_fiber_number, parsed.value.feeder_fiber_number)
        || !sameValue(existing.feed_from_location_id, parsed.value.feed_from_location_id)
        || !sameValue(existing.feed_from_custom, parsed.value.feed_from_custom)
        || !sameValue(existing.calix_shelf, parsed.value.calix_shelf)
        || !sameValue(existing.calix_card, parsed.value.calix_card)
        || !sameValue(existing.calix_port, parsed.value.calix_port)
        || JSON.stringify(existing.port_labels ?? []) !== JSON.stringify(parsed.value.port_labels)
        || !sameValue(existing.notes, parsed.value.notes);
      if (!changed) {
        result.unchanged += 1;
        continue;
      }
      await updateSplitter(existing.id, parsed.value);
      result.updated += 1;
    } else {
      await createSplitter(parsed.value);
      result.created += 1;
    }
  }

  for (const [index, row] of fibers.entries()) {
    const existingIdHint = rowId(row);
    const existingFiber = existingIdHint ? await getFiber(existingIdHint) : null;
    const originName = cell(row, "origin_location", "location") || existingFiber?.origin_location_name || "";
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
      circuit_id: keepText(cell(row, "path_label", "circuit_id", "circuit"), existingFiber?.path_label || existingFiber?.circuit_id),
      customer_id: keepText(cell(row, "customer_id", "customer"), existingFiber?.customer_id),
      fiber_type: cell(row, "fiber_type") || existingFiber?.fiber_type || "SMF OS2",
      connector_type: cell(row, "connector_type", "connector") || existingFiber?.connector_type || "LC/UPC",
      status: cell(row, "status") || existingFiber?.status || "Spare",
      notes: keepText(cell(row, "notes"), existingFiber?.notes),
      circuit_type: keepText(cell(row, "circuit_type", "type"), existingFiber?.circuit_type),
      circuit_speed: keepText(cell(row, "circuit_speed", "speed"), existingFiber?.circuit_speed),
      services: cell(row, "services", "service") || existingFiber?.services || [],
      origin_location_id: origin.id,
      origin_rack: keepText(cell(row, "origin_rack", "rack"), existingFiber?.origin_rack),
      origin_panel: keepText(cell(row, "origin_panel", "panel"), existingFiber?.origin_panel),
      origin_patch: keepText(cell(row, "origin_patch", "patch", "position"), existingFiber?.origin_patch),
      sheath_id: sheath?.id ?? (cable ? null : existingFiber?.sheath_id ?? null),
      sheath_fiber_number: keepNumber(cell(row, "sheath_fiber_number", "fiber_number"), existingFiber?.sheath_fiber_number),
      term_location_id: term?.id ?? (termName ? null : existingFiber?.term_location_id ?? null),
      term_rack: keepText(cell(row, "term_rack"), existingFiber?.term_rack),
      term_panel: keepText(cell(row, "term_panel"), existingFiber?.term_panel),
      term_patch: keepText(cell(row, "term_patch"), existingFiber?.term_patch),
      term_sheath_fiber_number: keepNumber(cell(row, "term_sheath_fiber_number"), existingFiber?.term_sheath_fiber_number),
      path_hops: cell(row, "path_hops") || existingFiber?.path_hops || [],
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
    const existingId = existingFiber?.id
      ?? await findFiberForImport(tied.circuit_id, tied.origin_location_id, tied.origin_rack, tied.origin_panel, tied.origin_patch);
    const current = existingFiber ?? (existingId ? await getFiber(existingId) : null);
    try {
      if (current) {
        const changed = !sameValue(current.circuit_id, tied.circuit_id)
          || !sameValue(current.customer_id, tied.customer_id)
          || !sameValue(current.fiber_type, tied.fiber_type)
          || !sameValue(current.connector_type, tied.connector_type)
          || !sameValue(current.status, tied.status)
          || !sameValue(current.notes, tied.notes)
          || !sameValue(current.circuit_type, tied.circuit_type)
          || !sameValue(current.circuit_speed, tied.circuit_speed)
          || JSON.stringify(current.services ?? []) !== JSON.stringify(tied.services ?? [])
          || !sameValue(current.origin_location_id, tied.origin_location_id)
          || !sameValue(current.origin_rack, tied.origin_rack)
          || !sameValue(current.origin_panel, tied.origin_panel)
          || !sameValue(current.origin_patch, tied.origin_patch)
          || !sameValue(current.sheath_id, tied.sheath_id)
          || !sameValue(current.sheath_fiber_number, tied.sheath_fiber_number)
          || !sameValue(current.term_location_id, tied.term_location_id)
          || !sameValue(current.term_rack, tied.term_rack)
          || !sameValue(current.term_panel, tied.term_panel)
          || !sameValue(current.term_patch, tied.term_patch)
          || !sameValue(current.term_sheath_fiber_number, tied.term_sheath_fiber_number)
          || JSON.stringify(current.path_hops ?? []) !== JSON.stringify(tied.path_hops ?? []);
        if (!changed) {
          result.unchanged += 1;
          continue;
        }
        const saved = await updateFiber(current.id, tied);
        if (!saved) {
          result.errors.push(`Fiber Records row ${index + 2}: record ${current.id} was not found`);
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

const PLANT_EXPORT_HEADERS = [
  "kind",
  "id",
  "name",
  "pole_number",
  "asset_id",
  "site_type",
  "mount_type",
  "capacity",
  "splitter_slots",
  "splitter_size",
  "host_location",
  "rack",
  "panel",
  "slot",
  "feeder_cable",
  "feeder_fiber",
  "owner",
  "pole_class",
  "address",
  "latitude",
  "longitude",
  "notes",
  "connector_type",
  "port_labels",
  "feed_from",
  "calix_shelf",
  "calix_card",
  "calix_port",
  "fiber_destination",
];

const FIBER_EXPORT_HEADERS = [
  "id",
  "circuit_id",
  "customer_id",
  "fiber_type",
  "connector_type",
  "status",
  "origin_location",
  "origin_rack",
  "origin_panel",
  "origin_patch",
  "sheath_id",
  "sheath_fiber_number",
  "fiber_color",
  "term_location",
  "term_rack",
  "term_panel",
  "term_patch",
  "term_sheath_fiber_number",
  "path_hops",
  "path_label",
  "circuit_type",
  "circuit_speed",
  "services",
  "notes",
];

export function excelTemplateSheets(): SheetTable[] {
  return [
    {
      name: "Instructions",
      rows: [
        ["How to import"],
        ["Use the same columns as Export plant CSV and Export CSV."],
        ["You can also import those exported CSV files directly."],
        ["Plant rows use kind: pole, location, splice_case, fiber_cabinet, patch_panel, or splitter."],
        ["Leave id blank to add a record. Keep the exported id to update that record."],
        ["If a row matches an existing record, only filled-in values that are different are changed."],
        ["Import never deletes records that are missing from the spreadsheet."],
        ["Delete any sample rows you do not want before importing."],
      ],
    },
    {
      name: "Plant",
      rows: [
        PLANT_EXPORT_HEADERS,
        ["location", "", "Example Cabinet", "", "FDH-99", "Fiber Cabinet", "Pad", "144", "4", "", "", "", "", "", "", "", "", "", "100 Main St", "47.6062", "-122.3321", "Delete this example row", "", "", "", "", "", "", ""],
        ["patch_panel", "", "Example Cabinet A1/P1", "", "", "Patch Panel", "", "24", "", "", "Example Cabinet", "A1", "P1", "", "", "", "", "", "", "", "", "Cabinet panel", "LC/UPC", "", "", "", "", "", "City Hall"],
      ],
    },
    {
      name: "Fiber Records",
      rows: [
        FIBER_EXPORT_HEADERS,
        ["", "CKT-900", "Example customer", "SMF OS2", "LC/UPC", "Spare", "Example Cabinet", "A1", "P1", "1", "", "", "", "", "", "", "", "", "[]", "CKT-900", "Ethernet", "1G", "Internet, Phone", "Delete this example row"],
      ],
    },
  ];
}
