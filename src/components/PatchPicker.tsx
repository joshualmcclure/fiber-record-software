"use client";

import { useEffect, useRef, useState } from "react";
import { padPort, parsePort } from "@/lib/panelTies";
import { panelPickerLabel } from "@/lib/panelLabel";
import {
  defaultPatch,
  findPanel,
  panelsAtLocation,
  portOptionLabel,
  portUse,
} from "@/lib/portOccupancy";
import type { FiberView, PatchPanel, PortJumper } from "@/lib/types";

export type PatchValue = { rack: string; panel: string; port: string };

function panelKey(panel: Pick<PatchPanel, "rack" | "panel">): string {
  return `${panel.rack}\t${panel.panel}`;
}

export function PatchPicker({
  locationId,
  panels,
  fibers,
  jumpers,
  value,
  onChange,
  ignoreFiberId,
  ignoreJumperId,
  ignoreLabel,
  blockWhen = "fiber",
  required = false,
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
  ignoreLabel?: string | null;
  blockWhen?: "fiber" | "jumper";
  required?: boolean;
  rackLabel?: string;
  panelLabel?: string;
  portLabel?: string;
}) {
  const [pendingPort, setPendingPort] = useState<string | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const locationPanels = locationId ? panelsAtLocation(panels, locationId) : [];
  const namedPanels = locationId && value.panel
    ? locationPanels.filter((panel) => panel.panel === value.panel)
    : [];
  const selectedPanel = locationId && value.panel
    ? (value.rack ? findPanel(panels, locationId, value.rack, value.panel) : null)
      ?? (namedPanels.length === 1 ? namedPanels[0] : null)
    : null;
  const selectedKey = selectedPanel
    ? panelKey(selectedPanel)
    : value.rack && value.panel
      ? panelKey(value)
      : "";
  const missingSaved = Boolean(value.panel && !selectedPanel);
  const portCount = selectedPanel?.port_count ?? 0;
  const ports = Array.from({ length: portCount }, (_, index) => index + 1);
  const currentPort = parsePort(value.port);
  if (currentPort && !ports.includes(currentPort)) ports.push(currentPort);
  const ranked = ports
    .map((port) => ({
      port,
      use: portUse(selectedPanel, port, fibers, jumpers, ignoreFiberId, ignoreJumperId, ignoreLabel),
    }))
    .sort((a, b) => Number(a.use.used) - Number(b.use.used) || a.port - b.port);

  useEffect(() => {
    if (!locationId) return;
    if (value.panel) return;
    const atLocation = panelsAtLocation(panels, locationId);
    if (atLocation.length !== 1) return;
    onChangeRef.current({ rack: atLocation[0].rack, panel: atLocation[0].panel, port: value.port });
  }, [locationId, panels, value.panel, value.port]);

  function blocked(port: string): string | null {
    const panel = selectedPanel;
    const number = parsePort(port);
    if (!panel || number == null) return null;
    const use = portUse(panel, number, fibers, jumpers, ignoreFiberId, ignoreJumperId, ignoreLabel);
    if (!use.used) return null;
    if (blockWhen === "jumper") {
      const jumper = jumpers.find((item) =>
        item.id !== ignoreJumperId &&
        ((item.a_panel_id === panel.id && item.a_port === number) || (item.b_panel_id === panel.id && item.b_port === number)),
      );
      return jumper ? `Port ${padPort(number)} is already jumpered.` : null;
    }
    const label = (ignoreLabel ?? "").trim().toLowerCase();
    const fiber = fibers.find((item) => item.id !== ignoreFiberId && !(label && (item.path_label || item.circuit_id || "").trim().toLowerCase() === label) && (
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

  function choosePanel(key: string) {
    if (!key) {
      onChange({ rack: "", panel: "", port: "" });
      return;
    }
    const panel = locationPanels.find((item) => panelKey(item) === key);
    if (!panel) return;
    onChange({ rack: panel.rack, panel: panel.panel, port: "" });
  }

  const pendingReason = pendingPort ? blocked(pendingPort) : null;

  return (
    <>
      <label className="field">{panelLabel}
        <select
          value={selectedKey}
          disabled={!locationId}
          required={required}
          onChange={(event) => choosePanel(event.target.value)}
        >
          <option value="">{locationId ? "Select panel" : "Select a location first"}</option>
          {missingSaved && (
            <option value={selectedKey}>{value.rack ? `Rack ${value.rack} · ${value.panel}` : value.panel}</option>
          )}
          {locationPanels.map((panel) => (
            <option key={panel.id} value={panelKey(panel)}>
              {panelPickerLabel(panel)}
            </option>
          ))}
        </select>
      </label>
      <label className="field">{portLabel}
        <select
          value={value.port ? padPort(value.port) : ""}
          disabled={!selectedPanel}
          required={required}
          onChange={(event) => choosePort(event.target.value)}
        >
          <option value="">{selectedPanel ? "Select port" : "Select a panel first"}</option>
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
