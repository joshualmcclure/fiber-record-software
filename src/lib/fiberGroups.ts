import { padPort } from "@/lib/panelTies";
import type { FiberFilters, FiberView, Location, PatchPanel, PortJumper, Splitter } from "@/lib/types";

export type FiberRecordGroup = {
  key: string;
  label: string;
  fibers: FiberView[];
  aFiber: FiberView;
  aLocation: string;
  zLocation: string;
  aLocationName: string;
  zLocationName: string;
  patchCount: number;
  status: string;
  customerId: string;
  fiberType: string;
  circuitType: string;
  circuitSpeed: string;
  services: string[];
};

type PortRef = {
  locationId: number;
  rack: string;
  panel: string;
  patch: string;
};

function portKey(port: PortRef): string {
  return `${port.locationId}|${port.rack}|${port.panel}|${padPort(port.patch)}`;
}

export function fiberRecordLabel(fiber: Pick<FiberView, "path_label" | "circuit_id">): string {
  return (fiber.path_label || fiber.circuit_id || "").trim();
}

export function fiberGroupKey(fiber: FiberView): string {
  const label = fiberRecordLabel(fiber);
  return label ? `label:${label.toLowerCase()}` : `id:${fiber.id}`;
}

function fiberPorts(fiber: FiberView): PortRef[] {
  const ports: PortRef[] = [{
    locationId: fiber.origin_location_id,
    rack: fiber.origin_rack,
    panel: fiber.origin_panel,
    patch: fiber.origin_patch,
  }];
  for (const hop of fiber.path_hops ?? []) {
    ports.push({ locationId: hop.location_id, rack: hop.rack, panel: hop.panel, patch: hop.patch });
  }
  if (fiber.term_location_id && fiber.term_rack && fiber.term_panel && fiber.term_patch) {
    ports.push({
      locationId: fiber.term_location_id,
      rack: fiber.term_rack,
      panel: fiber.term_panel,
      patch: fiber.term_patch,
    });
  }
  return ports;
}

function panelFor(panels: PatchPanel[], port: PortRef): PatchPanel | null {
  return panels.find((panel) =>
    panel.location_id === port.locationId && panel.rack === port.rack && panel.panel === port.panel,
  ) ?? null;
}

export function locationLabel(panels: PatchPanel[], port: PortRef, fallback: string): string {
  const panel = panelFor(panels, port);
  const z = panel?.fiber_destination?.trim() ?? "";
  return z || fallback;
}

function siteName(panels: PatchPanel[], port: PortRef | undefined, fallback: string): string {
  if (!port) return fallback;
  return panelFor(panels, port)?.location_name || fallback;
}

function jumpersForGroup(groupFibers: FiberView[], jumpers: PortJumper[], label: string): PortJumper[] {
  const keys = new Set(groupFibers.flatMap((fiber) => fiberPorts(fiber).map(portKey)));
  const needle = label.trim().toLowerCase();
  return jumpers.filter((jumper) => {
    if (needle && jumper.path_label.trim().toLowerCase() === needle) return true;
    const a = portKey({ locationId: jumper.location_id, rack: jumper.a_rack, panel: jumper.a_panel, patch: String(jumper.a_port) });
    const b = portKey({ locationId: jumper.location_id, rack: jumper.b_rack, panel: jumper.b_panel, patch: String(jumper.b_port) });
    return keys.has(a) || keys.has(b);
  });
}

export function orderedGroupPorts(
  fibers: FiberView[],
  panels: PatchPanel[],
  jumpers: PortJumper[],
  label: string,
): PortRef[] {
  const ports = new Map<string, PortRef>();
  const edges = new Map<string, string[]>();
  const addPort = (port: PortRef) => {
    const key = portKey(port);
    if (!ports.has(key)) ports.set(key, port);
    if (!edges.has(key)) edges.set(key, []);
    return key;
  };
  const addEdge = (a: PortRef, b: PortRef) => {
    const aKey = addPort(a);
    const bKey = addPort(b);
    if (aKey === bKey) return;
    if (!edges.get(aKey)?.includes(bKey)) edges.get(aKey)?.push(bKey);
    if (!edges.get(bKey)?.includes(aKey)) edges.get(bKey)?.push(aKey);
  };

  for (const fiber of fibers) {
    const fiberPortList = fiberPorts(fiber);
    for (let index = 0; index < fiberPortList.length; index += 1) {
      addPort(fiberPortList[index]);
      if (index > 0) addEdge(fiberPortList[index - 1], fiberPortList[index]);
    }
  }
  for (const jumper of jumpersForGroup(fibers, jumpers, label)) {
    addEdge(
      { locationId: jumper.location_id, rack: jumper.a_rack, panel: jumper.a_panel, patch: String(jumper.a_port) },
      { locationId: jumper.location_id, rack: jumper.b_rack, panel: jumper.b_panel, patch: String(jumper.b_port) },
    );
  }

  const endpoints = [...ports.keys()].filter((key) => (edges.get(key) ?? []).length <= 1);
  const originKeys = new Set(fibers.map((fiber) => portKey({
    locationId: fiber.origin_location_id,
    rack: fiber.origin_rack,
    panel: fiber.origin_panel,
    patch: fiber.origin_patch,
  })));
  const termKeys = new Set(fibers.flatMap((fiber) => {
    if (!fiber.term_location_id || !fiber.term_rack || !fiber.term_panel || !fiber.term_patch) return [];
    return [portKey({
      locationId: fiber.term_location_id,
      rack: fiber.term_rack,
      panel: fiber.term_panel,
      patch: fiber.term_patch,
    })];
  }));
  const startFiber = [...fibers].sort((a, b) => a.id - b.id).find((fiber) => {
    const origin = portKey({
      locationId: fiber.origin_location_id,
      rack: fiber.origin_rack,
      panel: fiber.origin_panel,
      patch: fiber.origin_patch,
    });
    return endpoints.includes(origin) && !termKeys.has(origin);
  });
  const preferred = startFiber ? portKey({
    locationId: startFiber.origin_location_id,
    rack: startFiber.origin_rack,
    panel: startFiber.origin_panel,
    patch: startFiber.origin_patch,
  }) : "";
  const start = (preferred && endpoints.includes(preferred) ? preferred : endpoints.find((key) => originKeys.has(key) && !termKeys.has(key)) ?? endpoints[0]) ?? [...ports.keys()][0];
  if (!start) return [];

  const ordered: PortRef[] = [];
  const walked = new Set<string>();
  let current: string | undefined = start;
  while (current && !walked.has(current)) {
    walked.add(current);
    const port = ports.get(current);
    if (port) ordered.push(port);
    current = (edges.get(current) ?? []).find((next) => !walked.has(next));
  }
  for (const [key, port] of ports) {
    if (!walked.has(key)) ordered.push(port);
  }
  void panels;
  return ordered;
}

export function patchCountForPorts(ports: PortRef[]): number {
  if (ports.length <= 1) return 0;
  let patches = 0;
  let openAtLocation: number | null = null;
  for (const port of ports.slice(1)) {
    if (openAtLocation === port.locationId) {
      openAtLocation = null;
      continue;
    }
    patches += 1;
    openAtLocation = port.locationId;
  }
  return patches;
}

function groupStatus(fibers: FiberView[]): string {
  if (fibers.some((fiber) => fiber.status === "Fault")) return "Fault";
  if (fibers.some((fiber) => fiber.status === "Active")) return "Active";
  if (fibers.some((fiber) => fiber.status === "Reserved")) return "Reserved";
  return fibers[0]?.status || "Spare";
}

export function groupFiberRecords(
  fibers: FiberView[],
  panels: PatchPanel[],
  jumpers: PortJumper[],
): FiberRecordGroup[] {
  const buckets = new Map<string, FiberView[]>();
  for (const fiber of fibers) {
    const key = fiberGroupKey(fiber);
    const list = buckets.get(key) ?? [];
    list.push(fiber);
    buckets.set(key, list);
  }

  const groups: FiberRecordGroup[] = [];
  for (const [key, members] of buckets) {
    const orderedMembers = [...members].sort((a, b) => a.id - b.id);
    const label = fiberRecordLabel(orderedMembers[0]) || "";
    const ports = orderedGroupPorts(orderedMembers, panels, jumpers, label);
    const start = ports[0];
    const end = ports[ports.length - 1];
    const aFiber = orderedMembers.find((fiber) =>
      start &&
      fiber.origin_location_id === start.locationId &&
      fiber.origin_rack === start.rack &&
      fiber.origin_panel === start.panel &&
      padPort(fiber.origin_patch) === padPort(start.patch),
    ) ?? orderedMembers[0];
    const aFallback = aFiber.origin_location_name;
    const zFallback = end
      ? (orderedMembers.find((fiber) => fiber.term_location_id === end.locationId)?.term_location_name
        || orderedMembers.find((fiber) => fiber.origin_location_id === end.locationId)?.origin_location_name
        || aFiber.term_location_name
        || "Dark / open")
      : (aFiber.term_location_name || "Dark / open");
    groups.push({
      key,
      label: label || "Untitled",
      fibers: orderedMembers,
      aFiber,
      aLocation: start ? locationLabel(panels, start, aFallback) : aFallback,
      zLocation: end && ports.length > 1 ? locationLabel(panels, end, zFallback || "Dark / open") : (aFiber.term_location_name || "Dark / open"),
      aLocationName: siteName(panels, start, aFallback),
      zLocationName: end && ports.length > 1 ? siteName(panels, end, zFallback || "Dark / open") : (aFiber.term_location_name || "Dark / open"),
      patchCount: patchCountForPorts(ports),
      status: groupStatus(orderedMembers),
      customerId: orderedMembers.find((fiber) => fiber.customer_id)?.customer_id ?? "",
      fiberType: aFiber.fiber_type,
      circuitType: orderedMembers.find((fiber) => fiber.circuit_type)?.circuit_type ?? "",
      circuitSpeed: orderedMembers.find((fiber) => fiber.circuit_speed)?.circuit_speed ?? "",
      services: orderedMembers.find((fiber) => (fiber.services ?? []).length > 0)?.services ?? [],
    });
  }

  return groups.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }) || a.aFiber.id - b.aFiber.id);
}

function fiberHaystack(
  fiber: FiberView,
  locations: Location[],
  splitters: Splitter[],
): string {
  const origin = locations.find((location) => location.id === fiber.origin_location_id);
  const term = locations.find((location) => location.id === fiber.term_location_id);
  const hopLocations = (fiber.path_hops ?? []).flatMap((hop) => {
    const location = locations.find((item) => item.id === hop.location_id);
    return [location?.name, location?.asset_id, location?.pole_number, hop.rack, hop.panel, hop.patch];
  });
  const hosted = splitters.filter((splitter) =>
    splitter.host_location_id === fiber.origin_location_id ||
    splitter.host_location_id === fiber.term_location_id ||
    (fiber.path_hops ?? []).some((hop) => hop.location_id === splitter.host_location_id),
  );
  return [
    fiber.circuit_id,
    fiber.path_label,
    fiber.customer_id,
    fiber.circuit_type,
    fiber.circuit_speed,
    ...(fiber.services ?? []),
    fiber.origin_location_name,
    fiber.term_location_name,
    fiber.cable_id,
    fiber.origin_rack,
    fiber.origin_panel,
    fiber.origin_patch,
    fiber.term_rack,
    fiber.term_panel,
    fiber.term_patch,
    fiber.status,
    fiber.notes,
    fiber.sheath_fiber_number,
    fiber.term_sheath_fiber_number,
    origin?.asset_id,
    origin?.pole_number,
    term?.asset_id,
    term?.pole_number,
    ...hopLocations,
    ...hosted.flatMap((splitter) => [splitter.splitter_id, splitter.name, splitter.size]),
  ].join(" ").toLowerCase();
}

function fiberTouchesLocation(fiber: FiberView, locationId: number): boolean {
  return fiber.origin_location_id === locationId
    || fiber.term_location_id === locationId
    || (fiber.path_hops ?? []).some((hop) => hop.location_id === locationId);
}

function fiberTouchesRack(fiber: FiberView, rack: string): boolean {
  return fiber.origin_rack.toLowerCase() === rack
    || (fiber.term_rack ?? "").toLowerCase() === rack
    || (fiber.path_hops ?? []).some((hop) => hop.rack.toLowerCase() === rack);
}

function fiberTouchesPanel(fiber: FiberView, panel: string): boolean {
  return fiber.origin_panel.toLowerCase() === panel
    || (fiber.term_panel ?? "").toLowerCase() === panel
    || (fiber.path_hops ?? []).some((hop) => hop.panel.toLowerCase() === panel);
}

function fiberTouchesPatch(fiber: FiberView, patch: string): boolean {
  const needle = padPort(patch).toLowerCase();
  const same = (value: string | null | undefined) => padPort(value ?? "").toLowerCase() === needle || (value ?? "").toLowerCase() === patch;
  return same(fiber.origin_patch)
    || same(fiber.term_patch)
    || (fiber.path_hops ?? []).some((hop) => same(hop.patch));
}

export function groupMatchesFilters(
  group: FiberRecordGroup,
  filters: FiberFilters,
  locations: Location[],
  splitters: Splitter[],
  jumpers: PortJumper[],
  panels: PatchPanel[],
): boolean {
  const q = filters.q.trim().toLowerCase();
  const groupJumpers = jumpersForGroup(group.fibers, jumpers, group.label === "Untitled" ? "" : group.label);
  if (q) {
    const jumperText = groupJumpers.flatMap((jumper) => [
      jumper.location_name,
      jumper.a_rack,
      jumper.a_panel,
      jumper.a_port,
      jumper.b_rack,
      jumper.b_panel,
      jumper.b_port,
      jumper.path_label,
      jumper.notes,
    ]).join(" ").toLowerCase();
    const zText = group.fibers.flatMap((fiber) => fiberPorts(fiber).map((port) => panelFor(panels, port)?.fiber_destination ?? "")).join(" ").toLowerCase();
    const hay = `${group.label} ${group.aLocation} ${group.zLocation} ${group.aLocationName} ${group.zLocationName} ${group.services.join(" ")} ${group.fibers.map((fiber) => fiberHaystack(fiber, locations, splitters)).join(" ")} ${jumperText} ${zText}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }
  if (filters.locationId) {
    const id = Number(filters.locationId);
    const jumperHere = groupJumpers.some((jumper) => jumper.location_id === id);
    if (!jumperHere && !group.fibers.some((fiber) => fiberTouchesLocation(fiber, id))) return false;
  }
  if (filters.rack) {
    const rack = filters.rack.toLowerCase();
    const jumperHere = groupJumpers.some((jumper) => jumper.a_rack.toLowerCase() === rack || jumper.b_rack.toLowerCase() === rack);
    if (!jumperHere && !group.fibers.some((fiber) => fiberTouchesRack(fiber, rack))) return false;
  }
  if (filters.panel) {
    const panel = filters.panel.toLowerCase();
    const jumperHere = groupJumpers.some((jumper) => jumper.a_panel.toLowerCase() === panel || jumper.b_panel.toLowerCase() === panel);
    if (!jumperHere && !group.fibers.some((fiber) => fiberTouchesPanel(fiber, panel))) return false;
  }
  if (filters.patch) {
    const patch = filters.patch.trim().toLowerCase();
    const jumperHere = groupJumpers.some((jumper) =>
      padPort(jumper.a_port).toLowerCase() === padPort(patch).toLowerCase() ||
      padPort(jumper.b_port).toLowerCase() === padPort(patch).toLowerCase() ||
      String(jumper.a_port) === patch ||
      String(jumper.b_port) === patch,
    );
    if (!jumperHere && !group.fibers.some((fiber) => fiberTouchesPatch(fiber, patch))) return false;
  }
  if (filters.sheathId && !group.fibers.some((fiber) => String(fiber.sheath_id ?? "") === filters.sheathId)) return false;
  if (filters.fiberNumber && !group.fibers.some((fiber) =>
    String(fiber.sheath_fiber_number ?? "") === filters.fiberNumber ||
    String(fiber.term_sheath_fiber_number ?? "") === filters.fiberNumber,
  )) return false;
  if (filters.status && !group.fibers.some((fiber) => fiber.status === filters.status) && group.status !== filters.status) return false;
  if (filters.service) {
    const needle = filters.service.toLowerCase();
    if (!group.services.some((service) => service.toLowerCase() === needle)) return false;
  }
  if (filters.circuit) {
    const needle = filters.circuit.toLowerCase();
    if (!group.fibers.some((fiber) => `${fiber.circuit_id} ${fiber.path_label}`.toLowerCase().includes(needle)) && !group.label.toLowerCase().includes(needle)) {
      return false;
    }
  }
  return true;
}

export function groupForFiber(groups: FiberRecordGroup[], fiberId: number | null): FiberRecordGroup | null {
  if (fiberId == null) return null;
  return groups.find((group) => group.fibers.some((fiber) => fiber.id === fiberId)) ?? null;
}
