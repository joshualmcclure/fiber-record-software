"use client";

import { useEffect, useRef, useState } from "react";
import { padPort, parsePort } from "@/lib/panelTies";
import {
  defaultPatch,
  findPanel,
  panelsInRack,
  portOptionLabel,
  portUse,
  racksAtLocation,
} from "@/lib/portOccupancy";
import { panelChoiceLabel } from "@/lib/panelLabel";
import type { FiberView, PatchPanel, PortJumper } from "@/lib/types";

export type PatchValue = { rack: string; panel: string; port: string };

export function PatchPicker({
  locationId,
  panels,
  fibers,
  jumpers,
  value,
  onChange,
  ignoreFiberId,
  ignoreJumperId,
  blockWhen = "fiber",
  required = false,
  rackLabel = "Rack",
  panelLabel = "Panel",
  portLabel = "Port",
}: {
  locationId: number | null;
  panels: PatchPanel[];
  fibers: FiberView[];
  jumpers: PortJumper[];
  value: PatchValue;
  onChange: (next: PatchValue) => void;
  ignoreFiberId?: number | null;
  ignoreJumperId?: number | null;
  blockWhen?: "fiber" | "jumper";
  required?: boolean;
  rackLabel?: string;
  panelLabel?: string;
  portLabel?: string;
}) {
  const [pendingPort, setPendingPort] = useState<string | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const racks = locationId ? racksAtLocation(panels, locationId) : [];
  const rackOptions = value.rack && !racks.includes(value.rack) ? [value.rack, ...racks] : racks;
  const rackPanels = locationId && value.rack ? panelsInRack(panels, locationId, value.rack) : [];
  const panelOptions = value.panel && !rackPanels.some((panel) => panel.panel === value.panel)
    ? [{ panel: value.panel, rack: value.rack, fiber_destination: "", notes: "", connector_type: "", port_count: 0 }, ...rackPanels]
    : rackPanels;
  const selectedPanel = locationId && value.rack && value.panel
    ? findPanel(panels, locationId, value.rack, value.panel)
    : null;
  const portCount = selectedPanel?.port_count ?? 0;
  const ports = Array.from({ length: portCount }, (_, index) => index + 1);
  const currentPort = parsePort(value.port);
  if (currentPort && !ports.includes(currentPort)) ports.push(currentPort);
  const ranked = ports
    .map((port) => ({
      port,
      use: portUse(selectedPanel, port, fibers, jumpers),
    }))
    .sort((a, b) => Number(a.use.used) - Number(b.use.used) || a.port - b.port);

  useEffect(() => {
    if (!locationId) return;
    const next = { rack: value.rack, panel: value.panel, port: value.port };
    let changed = false;
    const availableRacks = racksAtLocation(panels, locationId);
    if (!next.rack && availableRacks.length === 1) {
      next.rack = availableRacks[0];
      changed = true;
    }
    if (next.rack && !next.panel) {
      const inRack = panelsInRack(panels, locationId, next.rack);
      if (inRack.length === 1) {
        next.panel = inRack[0].panel;
        changed = true;
      }
    }
    if (changed) onChangeRef.current(next);
  }, [locationId, panels, value.rack, value.panel, value.port]);

  function blocked(port: string): string | null {
    const panel = selectedPanel;
    const number = parsePort(port);
    if (!panel || number == null) return null;
    const use = portUse(panel, number, fibers, jumpers, ignoreFiberId, ignoreJumperId);
    if (!use.used) return null;
    if (blockWhen === "jumper") {
      const jumper = jumpers.find((item) =>
        item.id !== ignoreJumperId &&
        ((item.a_panel_id === panel.id && item.a_port === number) || (item.b_panel_id === panel.id && item.b_port === number)),
      );
      return jumper ? `Port ${padPort(number)} is already jumpered.` : null;
    }
    const fiber = fibers.find((item) => item.id !== ignoreFiberId && (
      (item.origin_location_id === panel.location_id && item.origin_rack === panel.rack && item.origin_panel === panel.panel && padPort(item.origin_patch) === padPort(number)) ||
      (item.term_location_id === panel.location_id && item.term_rack === panel.rack && item.term_panel === panel.panel && item.term_patch != null && padPort(item.term_patch) === padPort(number)) ||
      (item.path_hops ?? []).some((hop) => hop.location_id === panel.location_id && hop.rack === panel.rack && hop.panel === panel.panel && padPort(hop.patch) === padPort(number))
    ));
    return fiber ? `Port ${padPort(number)} is already patched with ${fiber.path_label || fiber.circuit_id || "a fiber record"}.` : null;
  }

  function choosePort(port: string) {
    const reason = port ? blocked(port) : null;
    if (reason) {
      setPendingPort(port);
      return;
    }
    onChange({ ...value, port });
  }

  const pendingReason = pendingPort ? blocked(pendingPort) : null;

  return (
    <>
      <label className="field">{rackLabel}
        <select
          value={value.rack}
          disabled={!locationId}
          required={required}
          onChange={(event) => onChange({ rack: event.target.value, panel: "", port: "" })}
        >
          <option value="">{locationId ? "Select rack" : "Select a location first"}</option>
          {rackOptions.map((rack) => <option key={rack} value={rack}>{rack}</option>)}
        </select>
      </label>
      <label className="field">{panelLabel}
        <select
          value={value.panel}
          disabled={!value.rack}
          required={required}
          onChange={(event) => onChange({ ...value, panel: event.target.value, port: "" })}
        >
          <option value="">{value.rack ? "Select panel" : "Select a rack first"}</option>
          {panelOptions.map((panel) => (
            <option key={panel.panel} value={panel.panel}>
              {panelChoiceLabel(panel)}
            </option>
          ))}
        </select>
      </label>
      <label className="field">{portLabel}
        <select
          value={value.port ? padPort(value.port) : ""}
          disabled={!value.panel}
          required={required}
          onChange={(event) => choosePort(event.target.value)}
        >
          <option value="">{value.panel ? "Select port" : "Select a panel first"}</option>
          {ranked.map(({ port, use }) => (
            <option key={port} value={padPort(port)}>{portOptionLabel(port, use)}</option>
          ))}
        </select>
      </label>
      {pendingPort && pendingReason && (
        <div className="modal-backdrop patch-confirm">
          <div className="modal confirm-modal" role="dialog" aria-modal="true">
            <h2>Use this port anyway?</h2>
            <p>{pendingReason} Confirm to replace what is on it.</p>
            <div className="modal-actions">
              <button
                className="btn primary"
                type="button"
                onClick={() => {
                  onChange({ ...value, port: padPort(pendingPort) });
                  setPendingPort(null);
                }}
              >
                Replace port
              </button>
              <button className="btn" type="button" onClick={() => setPendingPort(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function patchAfterLocation(panels: PatchPanel[], locationId: string): PatchValue {
  if (!locationId) return { rack: "", panel: "", port: "" };
  return defaultPatch(panels, Number(locationId));
}
