import { pathLengthMeters } from "@/lib/geo";
import { fiberOnPort, padPort, parsePort, tiedEndForPort } from "@/lib/panelTies";
import type { FiberView, LatLng, PanelTie, PatchPanel, PortJumper, Sheath } from "@/lib/types";

export type TracePort = {
  panelId: number;
  port: number;
  locationId: number;
  locationName: string;
  rack: string;
  panel: string;
  zLocation: string;
};

export type PathTrace = {
  label: string;
  steps: string[];
  sheathIds: number[];
  route: LatLng[];
  jumperFeet: number;
};

function portKey(panelId: number, port: number): string {
  return `${panelId}:${port}`;
}

function panelFor(panels: PatchPanel[], locationId: number, rack: string, panel: string): PatchPanel | null {
  return panels.find((item) => item.location_id === locationId && item.rack === rack && item.panel === panel) ?? null;
}

function fiberPorts(fiber: FiberView, panels: PatchPanel[]): TracePort[] {
  const ports: TracePort[] = [];
  const origin = panelFor(panels, fiber.origin_location_id, fiber.origin_rack, fiber.origin_panel);
  const originPort = parsePort(fiber.origin_patch);
  if (origin && originPort) ports.push({ panelId: origin.id, port: originPort, locationId: origin.location_id, locationName: origin.location_name, rack: origin.rack, panel: origin.panel, zLocation: origin.fiber_destination || "" });
  if (fiber.term_location_id && fiber.term_rack && fiber.term_panel && fiber.term_patch) {
    const term = panelFor(panels, fiber.term_location_id, fiber.term_rack, fiber.term_panel);
    const termPort = parsePort(fiber.term_patch);
    if (term && termPort) ports.push({ panelId: term.id, port: termPort, locationId: term.location_id, locationName: term.location_name, rack: term.rack, panel: term.panel, zLocation: term.fiber_destination || "" });
  }
  for (const hop of fiber.path_hops ?? []) {
    const panel = panelFor(panels, hop.location_id, hop.rack, hop.panel);
    const port = parsePort(hop.patch);
    if (panel && port) ports.push({ panelId: panel.id, port, locationId: panel.location_id, locationName: panel.location_name, rack: panel.rack, panel: panel.panel, zLocation: panel.fiber_destination || "" });
  }
  return ports;
}

export function jumperForPort(jumpers: PortJumper[], panelId: number, port: number): PortJumper | null {
  return jumpers.find((jumper) =>
    (jumper.a_panel_id === panelId && jumper.a_port === port) ||
    (jumper.b_panel_id === panelId && jumper.b_port === port),
  ) ?? null;
}

export function jumperFarEnd(jumper: PortJumper, panelId: number, port: number): { panelId: number; port: number; rack: string; panel: string } {
  if (jumper.a_panel_id === panelId && jumper.a_port === port) {
    return { panelId: jumper.b_panel_id, port: jumper.b_port, rack: jumper.b_rack, panel: jumper.b_panel };
  }
  return { panelId: jumper.a_panel_id, port: jumper.a_port, rack: jumper.a_rack, panel: jumper.a_panel };
}

export function traceCircuitPath(input: {
  panel: PatchPanel;
  port: string;
  panels: PatchPanel[];
  fibers: FiberView[];
  ties: PanelTie[];
  jumpers: PortJumper[];
  sheaths: Sheath[];
}): PathTrace {
  const startPort = parsePort(input.port);
  const empty: PathTrace = { label: "", steps: [], sheathIds: [], route: [], jumperFeet: 0 };
  if (!startPort) return empty;
  const seen = new Set<string>();
  const queue: TracePort[] = [{
    panelId: input.panel.id,
    port: startPort,
    locationId: input.panel.location_id,
    locationName: input.panel.location_name,
    rack: input.panel.rack,
    panel: input.panel.panel,
    zLocation: input.panel.fiber_destination || "",
  }];
  const steps: string[] = [];
  const sheathIds: number[] = [];
  const route: LatLng[] = [];
  let jumperFeet = 0;
  let label = "";

  while (queue.length) {
    const current = queue.shift()!;
    const key = portKey(current.panelId, current.port);
    if (seen.has(key)) continue;
    seen.add(key);
    steps.push(`${current.rack}/${current.panel} Port ${padPort(current.port)}`);

    const fiber = fiberOnPort(input.fibers, current.locationId, current.rack, current.panel, String(current.port));
    if (fiber) {
      label = label || fiber.path_label || fiber.circuit_id;
      if (fiber.sheath_id && !sheathIds.includes(fiber.sheath_id)) {
        sheathIds.push(fiber.sheath_id);
        const sheath = input.sheaths.find((item) => item.id === fiber.sheath_id);
        if (sheath) route.push(...sheath.route);
      }
      for (const next of fiberPorts(fiber, input.panels)) {
        if (!seen.has(portKey(next.panelId, next.port))) queue.push(next);
      }
    }

    const jumper = jumperForPort(input.jumpers, current.panelId, current.port);
    if (jumper) {
      label = label || jumper.path_label;
      const far = jumperFarEnd(jumper, current.panelId, current.port);
      const farPanel = input.panels.find((item) => item.id === far.panelId);
      if (farPanel && !seen.has(portKey(far.panelId, far.port))) {
        jumperFeet += jumper.length_feet ?? 0;
        steps.push(`Jumpered to ${far.rack}/${far.panel} Port ${padPort(far.port)}`);
        queue.push({ panelId: far.panelId, port: far.port, locationId: farPanel.location_id, locationName: farPanel.location_name, rack: farPanel.rack, panel: farPanel.panel, zLocation: farPanel.fiber_destination || "" });
      }
    }

    const tied = tiedEndForPort(input.ties, input.panels, current.locationId, current.rack, current.panel, String(current.port));
    if (tied) {
      if (tied.sheathId && !sheathIds.includes(tied.sheathId)) {
        sheathIds.push(tied.sheathId);
        const sheath = input.sheaths.find((item) => item.id === tied.sheathId);
        if (sheath) route.push(...sheath.route);
      }
      const farPanel = input.panels.find((item) => item.id === tied.farPanelId);
      const farPort = parsePort(tied.farPatch);
      if (farPanel && farPort && !seen.has(portKey(farPanel.id, farPort))) {
        steps.push(`Tied to ${tied.farLocationName} ${tied.farRack}/${tied.farPanel} Port ${tied.farPatch}`);
        queue.push({ panelId: farPanel.id, port: farPort, locationId: farPanel.location_id, locationName: farPanel.location_name, rack: farPanel.rack, panel: farPanel.panel, zLocation: farPanel.fiber_destination || "" });
      }
    }
  }

  return { label, steps: orderedPathSteps(input, seen), sheathIds, route, jumperFeet };
}

export type OrderedHop = TracePort & { via: string };

export function orderedCircuitHops(input: {
  panel: PatchPanel;
  port: string;
  panels: PatchPanel[];
  fibers: FiberView[];
  ties: PanelTie[];
  jumpers: PortJumper[];
  sheaths: Sheath[];
}): OrderedHop[] {
  const trace = traceCircuitPath(input);
  const startPort = parsePort(input.port);
  if (!startPort) return [];
  const seen = new Set<string>();
  const queue: TracePort[] = [{
    panelId: input.panel.id,
    port: startPort,
    locationId: input.panel.location_id,
    locationName: input.panel.location_name,
    rack: input.panel.rack,
    panel: input.panel.panel,
    zLocation: input.panel.fiber_destination || "",
  }];
  while (queue.length) {
    const current = queue.shift()!;
    const key = portKey(current.panelId, current.port);
    if (seen.has(key)) continue;
    seen.add(key);
    const fiber = fiberOnPort(input.fibers, current.locationId, current.rack, current.panel, String(current.port));
    if (fiber) {
      for (const next of fiberPorts(fiber, input.panels)) {
        if (!seen.has(portKey(next.panelId, next.port))) queue.push(next);
      }
    }
    const jumper = jumperForPort(input.jumpers, current.panelId, current.port);
    if (jumper) {
      const far = jumperFarEnd(jumper, current.panelId, current.port);
      const farPanel = input.panels.find((item) => item.id === far.panelId);
      if (farPanel && !seen.has(portKey(far.panelId, far.port))) {
        queue.push({ panelId: far.panelId, port: far.port, locationId: farPanel.location_id, locationName: farPanel.location_name, rack: farPanel.rack, panel: farPanel.panel, zLocation: farPanel.fiber_destination || "" });
      }
    }
    const tied = tiedEndForPort(input.ties, input.panels, current.locationId, current.rack, current.panel, String(current.port));
    if (tied) {
      const farPanel = input.panels.find((item) => item.id === tied.farPanelId);
      const farPort = parsePort(tied.farPatch);
      if (farPanel && farPort && !seen.has(portKey(farPanel.id, farPort))) {
        queue.push({ panelId: farPanel.id, port: farPort, locationId: farPanel.location_id, locationName: farPanel.location_name, rack: farPanel.rack, panel: farPanel.panel, zLocation: farPanel.fiber_destination || "" });
      }
    }
  }
  void trace;
  return orderedHopWalk(input, seen);
}

function portLabel(port: TracePort): string {
  const z = port.zLocation.trim();
  const panelBit = z ? `${z} (${port.rack}/${port.panel})` : `${port.rack}/${port.panel}`;
  return `${port.locationName} · ${panelBit} Port ${padPort(port.port)}`;
}

function orderedPathSteps(
  input: {
    panels: PatchPanel[];
    fibers: FiberView[];
    ties: PanelTie[];
    jumpers: PortJumper[];
  },
  keys: Set<string>,
): string[] {
  const ports = new Map<string, TracePort>();
  const edges = new Map<string, { to: string; via: string }[]>();
  const addPort = (port: TracePort) => {
    const key = portKey(port.panelId, port.port);
    if (!keys.has(key)) return;
    ports.set(key, port);
    if (!edges.has(key)) edges.set(key, []);
  };
  const addEdge = (a: TracePort, b: TracePort, via: string) => {
    addPort(a);
    addPort(b);
    const aKey = portKey(a.panelId, a.port);
    const bKey = portKey(b.panelId, b.port);
    if (aKey === bKey) return;
    edges.get(aKey)?.push({ to: bKey, via });
    edges.get(bKey)?.push({ to: aKey, via });
  };

  for (const fiber of input.fibers) {
    const fiberPortsOnPath = fiberPorts(fiber, input.panels).filter((port) => keys.has(portKey(port.panelId, port.port)));
    for (let i = 0; i < fiberPortsOnPath.length; i += 1) {
      addPort(fiberPortsOnPath[i]);
      if (i > 0) addEdge(fiberPortsOnPath[i - 1], fiberPortsOnPath[i], "");
    }
  }
  for (const jumper of input.jumpers) {
    const aPanel = input.panels.find((panel) => panel.id === jumper.a_panel_id);
    const bPanel = input.panels.find((panel) => panel.id === jumper.b_panel_id);
    if (!aPanel || !bPanel) continue;
    addEdge(
      { panelId: aPanel.id, port: jumper.a_port, locationId: aPanel.location_id, locationName: aPanel.location_name, rack: aPanel.rack, panel: aPanel.panel, zLocation: aPanel.fiber_destination || "" },
      { panelId: bPanel.id, port: jumper.b_port, locationId: bPanel.location_id, locationName: bPanel.location_name, rack: bPanel.rack, panel: bPanel.panel, zLocation: bPanel.fiber_destination || "" },
      "Jumpered to",
    );
  }
  for (const key of keys) {
    const port = ports.get(key);
    if (!port) continue;
    const tied = tiedEndForPort(input.ties, input.panels, port.locationId, port.rack, port.panel, String(port.port));
    if (!tied) continue;
    const farPanel = input.panels.find((panel) => panel.id === tied.farPanelId);
    const farPort = parsePort(tied.farPatch);
    if (!farPanel || !farPort) continue;
    addEdge(port, {
      panelId: farPanel.id,
      port: farPort,
      locationId: farPanel.location_id,
      locationName: farPanel.location_name,
      rack: farPanel.rack,
      panel: farPanel.panel, zLocation: farPanel.fiber_destination || "",
    }, "Tied to");
  }

  const start = [...ports.keys()].find((key) => (edges.get(key) ?? []).length <= 1) ?? [...ports.keys()][0];
  if (!start) return [];
  const steps: string[] = [];
  const walked = new Set<string>();
  let current: string | undefined = start;
  let previous = "";
  while (current && !walked.has(current)) {
    walked.add(current);
    const port = ports.get(current);
    if (port) steps.push(previous ? `${previous} ${portLabel(port)}` : portLabel(port));
    const next: { to: string; via: string } | undefined = (edges.get(current) ?? []).find((edge) => !walked.has(edge.to));
    previous = next?.via ?? "";
    current = next?.to;
  }
  for (const key of ports.keys()) {
    if (!walked.has(key)) {
      const port = ports.get(key);
      if (port) steps.push(portLabel(port));
    }
  }
  return steps;
}

function orderedHopWalk(
  input: {
    panels: PatchPanel[];
    fibers: FiberView[];
    ties: PanelTie[];
    jumpers: PortJumper[];
  },
  keys: Set<string>,
): OrderedHop[] {
  const steps = orderedPathSteps(input, keys);
  void steps;
  const ports = new Map<string, TracePort>();
  const edges = new Map<string, { to: string; via: string }[]>();
  const addPort = (port: TracePort) => {
    const key = portKey(port.panelId, port.port);
    if (!keys.has(key)) return;
    ports.set(key, port);
    if (!edges.has(key)) edges.set(key, []);
  };
  const addEdge = (a: TracePort, b: TracePort, via: string) => {
    addPort(a);
    addPort(b);
    const aKey = portKey(a.panelId, a.port);
    const bKey = portKey(b.panelId, b.port);
    if (aKey === bKey) return;
    edges.get(aKey)?.push({ to: bKey, via });
    edges.get(bKey)?.push({ to: aKey, via });
  };
  for (const fiber of input.fibers) {
    const fiberPortsOnPath = fiberPorts(fiber, input.panels).filter((port) => keys.has(portKey(port.panelId, port.port)));
    for (let i = 0; i < fiberPortsOnPath.length; i += 1) {
      addPort(fiberPortsOnPath[i]);
      if (i > 0) addEdge(fiberPortsOnPath[i - 1], fiberPortsOnPath[i], "Cable");
    }
  }
  for (const jumper of input.jumpers) {
    const aPanel = input.panels.find((panel) => panel.id === jumper.a_panel_id);
    const bPanel = input.panels.find((panel) => panel.id === jumper.b_panel_id);
    if (!aPanel || !bPanel) continue;
    addEdge(
      { panelId: aPanel.id, port: jumper.a_port, locationId: aPanel.location_id, locationName: aPanel.location_name, rack: aPanel.rack, panel: aPanel.panel, zLocation: aPanel.fiber_destination || "" },
      { panelId: bPanel.id, port: jumper.b_port, locationId: bPanel.location_id, locationName: bPanel.location_name, rack: bPanel.rack, panel: bPanel.panel, zLocation: bPanel.fiber_destination || "" },
      "Jumper",
    );
  }
  for (const key of keys) {
    const port = ports.get(key);
    if (!port) continue;
    const tied = tiedEndForPort(input.ties, input.panels, port.locationId, port.rack, port.panel, String(port.port));
    if (!tied) continue;
    const farPanel = input.panels.find((panel) => panel.id === tied.farPanelId);
    const farPort = parsePort(tied.farPatch);
    if (!farPanel || !farPort) continue;
    addEdge(port, {
      panelId: farPanel.id,
      port: farPort,
      locationId: farPanel.location_id,
      locationName: farPanel.location_name,
      rack: farPanel.rack,
      panel: farPanel.panel, zLocation: farPanel.fiber_destination || "",
    }, "Cable");
  }
  const start = [...ports.keys()].find((key) => (edges.get(key) ?? []).length <= 1) ?? [...ports.keys()][0];
  if (!start) return [];
  const hops: OrderedHop[] = [];
  const walked = new Set<string>();
  let current: string | undefined = start;
  let via = "";
  while (current && !walked.has(current)) {
    walked.add(current);
    const port = ports.get(current);
    if (port) hops.push({ ...port, via });
    const next: { to: string; via: string } | undefined = (edges.get(current) ?? []).find((edge) => !walked.has(edge.to));
    via = next?.via ?? "";
    current = next?.to;
  }
  for (const key of ports.keys()) {
    if (!walked.has(key)) {
      const port = ports.get(key);
      if (port) hops.push({ ...port, via: "" });
    }
  }
  return hops;
}

export function traceDistanceFeet(trace: PathTrace): number {
  return pathLengthMeters(trace.route) * 3.280839895 + trace.jumperFeet;
}
