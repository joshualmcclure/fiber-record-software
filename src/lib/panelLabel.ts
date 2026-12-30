import type { PatchPanel } from "@/lib/types";

export function panelZLocation(panel: Pick<PatchPanel, "fiber_destination"> | null | undefined): string {
  return panel?.fiber_destination?.trim() ?? "";
}

export function panelPrimaryLabel(panel: Pick<PatchPanel, "fiber_destination" | "panel" | "notes"> | null | undefined): string {
  const z = panelZLocation(panel);
  if (z) return z;
  if (panel?.panel) return panel.panel;
  return panel?.notes?.trim() || "Panel";
}

export function panelSecondaryLabel(panel: Pick<PatchPanel, "rack" | "panel" | "connector_type" | "port_count"> | null | undefined): string {
  if (!panel) return "";
  const parts = [`Rack ${panel.rack}`, panel.panel];
  if (panel.connector_type) parts.push(panel.connector_type);
  if (panel.port_count) parts.push(`${panel.port_count} ports`);
  return parts.join(" · ");
}

export function panelChoiceLabel(panel: Pick<PatchPanel, "fiber_destination" | "rack" | "panel" | "notes" | "connector_type" | "port_count">): string {
  const primary = panelPrimaryLabel(panel);
  const secondary = panelSecondaryLabel(panel);
  return secondary ? `${primary} · ${secondary}` : primary;
}

export function panelPickerLabel(panel: Pick<PatchPanel, "fiber_destination" | "rack" | "panel" | "notes">): string {
  const z = panelZLocation(panel);
  const secondary = `Rack ${panel.rack} · ${panel.panel}`;
  return z ? `${z} · ${secondary}` : secondary;
}
