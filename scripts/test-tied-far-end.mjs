import assert from "node:assert/strict";
import { fiberForTiedPort, fiberOnPort, tiedEndForPort } from "../src/lib/panelTies.ts";

const panels = [
  { id: 1, location_id: 10, location_name: "Jasper BO", rack: "B1", panel: "P1", port_count: 24, connector_type: "LC/UPC" },
  { id: 2, location_id: 20, location_name: "Philadelphia Heights", rack: "B1", panel: "P1", port_count: 24, connector_type: "LC/UPC" },
];

const ties = [{
  id: 1,
  a_panel_id: 1,
  b_panel_id: 2,
  a_location_id: 10,
  b_location_id: 20,
  a_location_name: "Jasper BO",
  b_location_name: "Philadelphia Heights",
  a_rack: "B1",
  b_rack: "B1",
  a_panel: "P1",
  b_panel: "P1",
  a_start_port: 4,
  b_start_port: 8,
  sheath_start_fiber: 1,
  port_count: 4,
  fiber_count: 12,
  fiber_counts: [12],
  direction: "Toward Philadelphia Heights",
  sheath_id: 9,
  cable_id: "JAS-PHL",
}];

const tied = tiedEndForPort(ties, panels, 10, "B1", "P1", "4");
assert.equal(tied?.fiberNumber, 1);
assert.equal(tied?.farLocationName, "Philadelphia Heights");
assert.equal(tied?.farPatch, "08");

const spare = {
  id: 1,
  status: "Spare",
  circuit_id: "SPARE-PHL-08",
  path_label: "SPARE-PHL-08",
  origin_location_id: 20,
  origin_rack: "B1",
  origin_panel: "P1",
  origin_patch: "08",
  term_location_id: null,
  term_rack: null,
  term_panel: null,
  term_patch: null,
  path_hops: [],
};
const circuit = {
  id: 2,
  status: "Active",
  circuit_id: "ETC TEST 1",
  path_label: "ETC TEST 1",
  origin_location_id: 10,
  origin_rack: "B1",
  origin_panel: "P1",
  origin_patch: "04",
  term_location_id: 20,
  term_rack: "B1",
  term_panel: "P1",
  term_patch: "08",
  path_hops: [],
};

assert.equal(fiberOnPort([spare, circuit], 20, "B1", "P1", "8")?.path_label, "ETC TEST 1");
assert.equal(fiberForTiedPort([spare, circuit], ties, panels, 20, "B1", "P1", "8")?.path_label, "ETC TEST 1");
assert.equal(fiberForTiedPort([circuit], ties, panels, 20, "B1", "P1", "8")?.path_label, "ETC TEST 1");

const unterminated = { ...circuit, id: 3, term_location_id: null, term_rack: null, term_panel: null, term_patch: null };
assert.equal(fiberForTiedPort([unterminated], ties, panels, 20, "B1", "P1", "8")?.path_label, "ETC TEST 1");

console.log("tied far-end fiber 1 mapping passed");
