"use client";

import { formatDistance, pathDistance } from "@/lib/geo";
import type { LatLng } from "@/lib/types";

export function PathDistanceReadout({
  route,
  cableId,
  missingLabel = "This sheath has no mapped route yet.",
  onViewPath,
  onDrawPath,
  extraFeet = 0,
}: {
  route: LatLng[] | null | undefined;
  cableId?: string | null;
  missingLabel?: string;
  onViewPath?: () => void;
  onDrawPath?: () => void;
  extraFeet?: number;
}) {
  const measured = pathDistance(route);
  const distance = measured
    ? {
        ...measured,
        feet: measured.feet + extraFeet,
        inches: measured.inches + extraFeet * 12,
        meters: measured.meters + extraFeet * 0.3048,
        miles: measured.miles + extraFeet / 5280,
      }
    : extraFeet > 0
      ? { feet: extraFeet, inches: extraFeet * 12, meters: extraFeet * 0.3048, miles: extraFeet / 5280 }
      : null;
  if (!distance) {
    return (
      <div className="path-distance missing">
        <div className="muted">Overall fiber length{cableId ? ` · ${cableId}` : ""}</div>
        <p>{missingLabel}</p>
        <div className="row-actions">
          {onDrawPath && (
            <button className="btn primary" type="button" onClick={onDrawPath}>
              Draw path on map
            </button>
          )}
          {onViewPath && (
            <button className="btn" type="button" onClick={onViewPath}>
              View Path on Map
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="path-distance">
      <div className="muted">Overall fiber length{cableId ? ` · ${cableId}` : ""}</div>
      <div className="distance-grid">
        <div>
          <strong>{formatDistance(distance.feet, 1)} ft</strong>
          <span>Feet</span>
        </div>
        <div>
          <strong>{formatDistance(distance.inches, 1)} in</strong>
          <span>Inches</span>
        </div>
        <div>
          <strong>{formatDistance(distance.meters, 1)} m</strong>
          <span>Meters</span>
        </div>
        <div>
          <strong>{formatDistance(distance.miles, 3)} mi</strong>
          <span>Miles</span>
        </div>
      </div>
      {onViewPath && (
        <div className="row-actions">
          <button className="btn" type="button" onClick={onViewPath}>
            View Path on Map
          </button>
        </div>
      )}
    </div>
  );
}
