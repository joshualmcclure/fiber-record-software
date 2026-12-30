"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client";
import { buildFiberDesign, designRows, wrapSiteName, type DesignCallout, type FiberDesign } from "@/lib/fiberDesign";
import type { Bootstrap } from "@/lib/types";

const BOX_W = 168;
const BOX_H = 92;
const GAP = 118;
const ROW_H = 250;
const LEFT = 36;

function Callout({ callout, x, anchor }: { callout: DesignCallout; x: number; anchor: "start" | "end" }) {
  const lines = [callout.fiber, callout.ppp, callout.connector].filter(Boolean);
  return (
    <text x={x} y={28} textAnchor={anchor} fill="#DC2626" fontSize="11" fontWeight="700">
      {lines.map((line, index) => (
        <tspan key={line} x={x} dy={index === 0 ? 0 : 13}>{line}</tspan>
      ))}
    </text>
  );
}

function DesignSheet({ design }: { design: FiberDesign }) {
  const rows = designRows(design.sites.length);
  const width = LEFT * 2 + Math.min(5, Math.max(design.sites.length, 1)) * BOX_W + Math.max(0, Math.min(5, design.sites.length) - 1) * GAP;
  const height = 40 + rows.length * ROW_H;
  return (
    <svg className="fiber-design-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${design.label} fiber design`}>
      {rows.map((row, rowIndex) => {
        const y = 78 + rowIndex * ROW_H;
        return (
          <g key={rowIndex}>
            {rowIndex > 0 && (
              <path
                d={`M ${LEFT + BOX_W / 2} ${y - ROW_H + BOX_H} C ${LEFT + BOX_W / 2} ${y - 36}, ${LEFT + BOX_W / 2} ${y - 36}, ${LEFT + BOX_W / 2} ${y}`}
                fill="none"
                stroke="#666666"
                strokeWidth="1"
              />
            )}
            {row.map((siteIndex, column) => {
              const site = design.sites[siteIndex];
              const x = LEFT + column * (BOX_W + GAP);
              const next = design.sites[siteIndex + 1];
              const lines = wrapSiteName(site.name);
              return (
                <g key={`${site.locationId}-${siteIndex}`}>
                  {site.incoming && <Callout callout={site.incoming} x={x} anchor="start" />}
                  {site.outgoing && <Callout callout={site.outgoing} x={x + BOX_W} anchor="end" />}
                  <rect x={x} y={y} width={BOX_W} height={BOX_H} fill="#F3F4F6" stroke="#555555" strokeWidth="1" />
                  {lines.map((line, lineIndex) => (
                    <text
                      key={line}
                      x={x + BOX_W / 2}
                      y={y + 28 + lineIndex * 14}
                      textAnchor="middle"
                      fill="#111111"
                      fontSize="12"
                      fontWeight="700"
                    >
                      {line}
                    </text>
                  ))}
                  {site.equipment && (
                    <text x={x + BOX_W / 2} y={y + BOX_H - 10} textAnchor="middle" fill="#111111" fontSize="9">
                      {site.equipment}
                    </text>
                  )}
                  {site.through && (
                    <text x={x + BOX_W / 2} y={y + BOX_H + 18} textAnchor="middle" fill="#DC2626" fontSize="11" fontWeight="700">
                      {site.through}
                    </text>
                  )}
                  {next && column < row.length - 1 && (
                    <g>
                      <line x1={x + BOX_W} y1={y + BOX_H / 2} x2={x + BOX_W + GAP} y2={y + BOX_H / 2} stroke="#666666" strokeWidth="1" />
                      {site.cableToNext && (
                        <text x={x + BOX_W + GAP / 2} y={y + BOX_H / 2 + 16} textAnchor="middle" fill="#111111" fontSize="11">
                          {site.cableToNext}
                        </text>
                      )}
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}

export default function FiberDesignPage() {
  const [design, setDesign] = useState<FiberDesign | null>(null);
  const [error, setError] = useState("");
  const [initials, setInitials] = useState("");
  const stampDate = useMemo(() => new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "2-digit",
    day: "2-digit",
    year: "numeric",
  }).format(new Date()), []);

  useEffect(() => {
    setInitials(window.localStorage.getItem("strandtrace-design-initials") ?? "");
    const params = new URLSearchParams(window.location.search);
    api<Bootstrap>("/api/bootstrap")
      .then((data) => {
        const next = buildFiberDesign(
          {
            locations: data.locations,
            panels: data.panels,
            fibers: data.fibers,
            ties: data.panelTies,
            jumpers: data.portJumpers ?? [],
            sheaths: data.sheaths,
            maps: data.panelPortFibers ?? [],
            splitters: data.splitters ?? [],
          },
          {
            fiberId: Number(params.get("fiber")) || null,
            label: params.get("label") ?? "",
          },
        );
        if (!next) setError("No circuit matched that path label or fiber record.");
        else setDesign(next);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load the fiber design"));
  }, []);

  if (error) return <main className="fiber-design"><p>{error}</p></main>;
  if (!design) return <main className="fiber-design"><p>Loading fiber design…</p></main>;

  return (
    <main className="fiber-design">
      <div className="fiber-design-toolbar">
        <Link className="btn" href="/circuits">Back to circuits</Link>
        <label>
          Initials
          <input
            value={initials}
            onChange={(event) => {
              setInitials(event.target.value);
              window.localStorage.setItem("strandtrace-design-initials", event.target.value);
            }}
            placeholder="CL/BB"
          />
        </label>
        <button className="btn primary" type="button" onClick={() => window.print()}>Print / Save PDF</button>
      </div>
      <header className="fiber-design-title">
        <h1>{design.label || "Circuit"}</h1>
        {design.subtitle && <p>{design.subtitle}</p>}
      </header>
      <div className="fiber-design-canvas">
        <DesignSheet design={design} />
      </div>
      <footer className="fiber-design-stamp">{[initials.trim(), stampDate].filter(Boolean).join(" ")}</footer>
    </main>
  );
}
