import { fiberOnPort, padPort, tiedEndForPort } from "@/lib/panelTies";
import {
  createFiber,
  createPanelTie,
  deleteFiber,
  deletePanelTie,
  deletePortJumper,
  ensureFiberPath,
  mergePaths,
  listFibers,
  listPanelPortFibers,
  listPanelTies,
  listPanels,
  listPortJumpers,
  savePortJumper,
  setPathLabel,
  setPathDetails,
  validatePanelTie,
  type FiberInput,
} from "@/lib/queries";
import { sheathFiberForPort } from "@/lib/panelPortFibers";
import { renameCircuitAttachments } from "@/lib/circuitAttachmentStore";
import type { PatchPanel } from "@/lib/types";

export type CircuitPort = {
  location_id: number;
  rack: string;
  panel: string;
  port: string;
};

export type CircuitStop = {
  location_id: number;
  in_port: CircuitPort | null;
  out_port: CircuitPort | null;
};

export type CircuitBuildInput = {
  label: string;
  stops: CircuitStop[];
  create_missing_ties?: boolean;
  fiber_count?: number;
  direction?: string;
  replace_label?: string;
  customer_id?: string;
  fiber_type?: string;
  connector_type?: string;
  status?: string;
  notes?: string;
  sheath_id?: number | null;
  sheath_fiber_number?: number | null;
  circuit_type?: string | null;
  circuit_speed?: string | null;
  services?: string[];
};

function panelFor(panels: PatchPanel[], port: CircuitPort): PatchPanel | null {
  return panels.find((panel) => panel.location_id === port.location_id && panel.rack === port.rack && panel.panel === port.panel) ?? null;
}

export async function saveBuiltCircuit(input: CircuitBuildInput): Promise<{ label: string; fibers: number; jumpers: number }> {
  const label = input.label.trim();
  if (!label) throw new Error("Path label is required");
  if (input.stops.length < 2) throw new Error("A circuit needs an A end and a Z end");
  const panels = await listPanels();
  const maps = await listPanelPortFibers();

  if (input.replace_label) {
    const [fibers, jumpers] = await Promise.all([listFibers(), listPortJumpers()]);
    for (const fiber of fibers) {
      if ((fiber.path_label || fiber.circuit_id) === input.replace_label) await deleteFiber(fiber.id);
    }
    for (const jumper of jumpers) {
      if (jumper.path_label === input.replace_label) await deletePortJumper(jumper.id);
    }
  }

  let fiberCount = 0;
  let jumperCount = 0;
  let pathId: number | null = null;
  const createdFiberIds: number[] = [];
  const createdJumperIds: number[] = [];
  const createdTieIds: number[] = [];

  try {
  for (let index = 0; index < input.stops.length - 1; index += 1) {
    const from = input.stops[index].out_port;
    const to = input.stops[index + 1].in_port;
    if (!from || !to) throw new Error("Each cable hop needs an OUT port and the next IN port");
    const fromPanel = panelFor(panels, from);
    const toPanel = panelFor(panels, to);
    if (!fromPanel || !toPanel) throw new Error("A selected panel was not found");

    let ties = await listPanelTies();
    let tied = tiedEndForPort(ties, panels, from.location_id, from.rack, from.panel, from.port);
    const fromAssign = sheathFiberForPort({
      panel: fromPanel,
      port: from.port,
      fiber: null,
      maps,
      ties,
      panels,
    });
    if (!tied && input.create_missing_ties) {
      const fiberTotal = input.fiber_count && input.fiber_count > 0 ? input.fiber_count : 24;
      const tieInput = {
        sheath_id: fromAssign.sheathId,
        a_panel_id: fromPanel.id,
        b_panel_id: toPanel.id,
        a_start_port: Number(from.port),
        b_start_port: Number(to.port),
        sheath_start_fiber: fromAssign.fiberNumber ?? 1,
        port_count: 1,
        fiber_count: fiberTotal,
        fiber_counts: [fiberTotal],
        direction: input.direction?.trim() || "Toward Z",
        notes: `Created while building ${label}`,
      };
      const problem = await validatePanelTie(tieInput);
      if (problem) throw new Error(problem);
      const createdTie = await createPanelTie(tieInput);
      createdTieIds.push(createdTie.id);
      ties = await listPanelTies();
      tied = tiedEndForPort(ties, panels, from.location_id, from.rack, from.panel, from.port);
    }

    const savedFrom = sheathFiberForPort({
      panel: fromPanel,
      port: from.port,
      fiber: null,
      maps,
      ties,
      panels,
    });
    const savedTo = sheathFiberForPort({
      panel: toPanel,
      port: to.port,
      fiber: null,
      maps,
      ties,
      panels,
    });

    const fiberInput: FiberInput = {
      circuit_id: label,
      customer_id: input.customer_id ?? "",
      fiber_type: input.fiber_type || "SMF OS2",
      connector_type: fromPanel.connector_type || input.connector_type || "LC/UPC",
      status: input.status || "Active",
      notes: input.notes ?? "",
      origin_location_id: from.location_id,
      origin_rack: from.rack,
      origin_panel: from.panel,
      origin_patch: padPort(from.port),
      sheath_id: savedFrom.sheathId ?? tied?.sheathId ?? (index === 0 ? input.sheath_id ?? null : null),
      sheath_fiber_number: savedFrom.fiberNumber ?? tied?.fiberNumber ?? (index === 0 ? input.sheath_fiber_number ?? null : null),
      term_location_id: to.location_id,
      term_rack: to.rack,
      term_panel: to.panel,
      term_patch: padPort(to.port),
      term_sheath_fiber_number: savedTo.fiberNumber ?? tied?.fiberNumber ?? null,
      path_hops: [],
      circuit_type: input.circuit_type ?? null,
      circuit_speed: input.circuit_speed ?? null,
      services: input.services ?? [],
    };
    const existingFibers = await listFibers();
    const farBusy = fiberOnPort(existingFibers, to.location_id, to.rack, to.panel, to.port);
    const nearBusy = fiberOnPort(existingFibers, from.location_id, from.rack, from.panel, from.port);
    if (farBusy && farBusy.status !== "Spare") {
      throw new Error(`Far-end port ${to.rack}/${to.panel}/${padPort(to.port)} is already assigned to ${farBusy.path_label || farBusy.circuit_id || "another circuit"}`);
    }
    if (nearBusy && nearBusy.status !== "Spare") {
      throw new Error(`Outgoing port ${from.rack}/${from.panel}/${padPort(from.port)} is already assigned to ${nearBusy.path_label || nearBusy.circuit_id || "another circuit"}`);
    }
    const created = await createFiber(fiberInput);
    createdFiberIds.push(created.id);
    const hopPathId = await ensureFiberPath(created.id, label);
    if (pathId == null) pathId = hopPathId;
    else if (hopPathId !== pathId) await mergePaths(pathId, hopPathId, label);
    fiberCount += 1;
  }

  for (const stop of input.stops) {
    if (!stop.in_port || !stop.out_port) continue;
    if (stop.in_port.rack === stop.out_port.rack && stop.in_port.panel === stop.out_port.panel && padPort(stop.in_port.port) === padPort(stop.out_port.port)) {
      continue;
    }
    const inPanel = panelFor(panels, stop.in_port);
    const outPanel = panelFor(panels, stop.out_port);
    if (!inPanel || !outPanel) throw new Error("A jumper panel was not found");
    const saved = await savePortJumper({
      a_panel_id: inPanel.id,
      a_port: Number(stop.in_port.port),
      b_panel_id: outPanel.id,
      b_port: Number(stop.out_port.port),
      connector_type: inPanel.connector_type || "LC/UPC",
      length_feet: null,
      notes: "",
      keep_label: label,
      replace: true,
    });
    createdJumperIds.push(saved.id);
    jumperCount += 1;
  }

  if (pathId) {
    await setPathLabel(pathId, label);
    await setPathDetails(pathId, { circuit_type: input.circuit_type ?? null, circuit_speed: input.circuit_speed ?? null, services: input.services ?? [] });
  }
  if (input.replace_label && input.replace_label.trim() && input.replace_label.trim() !== label) {
    await renameCircuitAttachments(input.replace_label, label);
  }
  return { label, fibers: fiberCount, jumpers: jumperCount };
  } catch (error) {
    for (const id of createdJumperIds) await deletePortJumper(id);
    for (const id of createdFiberIds) await deleteFiber(id);
    for (const id of createdTieIds) await deletePanelTie(id);
    throw error;
  }
}
