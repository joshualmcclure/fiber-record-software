import assert from "node:assert/strict";
import { groupFiberRecords, groupMatchesFilters, patchCountForPorts, orderedGroupPorts } from "../src/lib/fiberGroups.ts";
import { buildCircuitExport } from "../src/lib/circuitExport.ts";

const panels = [
  { id: 1, location_id: 1, location_name: "Harborview CO-01", rack: "A1", panel: "P1", port_count: 24, connector_type: "LC/UPC", fiber_destination: "Harborview CO handoff" },
  { id: 2, location_id: 3, location_name: "Waterfront FDH-07", rack: "C1", panel: "P1", port_count: 24, connector_type: "LC/UPC", fiber_destination: "Waterfront cabinet" },
  { id: 3, location_id: 5, location_name: "City Hall", rack: "B1", panel: "P1", port_count: 12, connector_type: "LC/UPC", fiber_destination: "City Hall demarc" },
];

function fiber(partial) {
  return {
    id: 1,
    circuit_id: "",
    customer_id: "",
    fiber_type: "SMF OS2",
    connector_type: "LC/UPC",
    status: "Active",
    notes: "",
    origin_location_id: 1,
    origin_rack: "A1",
    origin_panel: "P1",
    origin_patch: "01",
    sheath_id: 9,
    sheath_fiber_number: 1,
    term_location_id: null,
    term_rack: null,
    term_panel: null,
    term_patch: null,
    term_sheath_fiber_number: null,
    path_hops: [],
    path_id: null,
    path_label: "",
    is_sample: false,
    created_at: "",
    updated_at: "",
    origin_location_name: "Harborview CO-01",
    term_location_name: null,
    cable_id: "HV-BB-144",
    sheath_name: "Backbone",
    ...partial,
  };
}

const hops = [
  fiber({
    id: 11,
    circuit_id: "ETC TEST 1",
    path_label: "ETC TEST 1",
    origin_patch: "02",
    term_location_id: 3,
    term_location_name: "Waterfront FDH-07",
    term_rack: "C1",
    term_panel: "P1",
    term_patch: "04",
    term_sheath_fiber_number: 4,
  }),
  fiber({
    id: 12,
    circuit_id: "ETC TEST 1",
    path_label: "etc test 1",
    origin_location_id: 3,
    origin_location_name: "Waterfront FDH-07",
    origin_rack: "C1",
    origin_panel: "P1",
    origin_patch: "08",
    sheath_fiber_number: 8,
    term_location_id: 5,
    term_location_name: "City Hall",
    term_rack: "B1",
    term_panel: "P1",
    term_patch: "03",
    term_sheath_fiber_number: 3,
  }),
  fiber({
    id: 20,
    circuit_id: "SOLO-1",
    path_label: "SOLO-1",
    origin_patch: "10",
    term_location_id: 3,
    term_location_name: "Waterfront FDH-07",
    term_rack: "C1",
    term_panel: "P1",
    term_patch: "11",
  }),
  fiber({ id: 30, circuit_id: "", path_label: "", origin_patch: "12" }),
  fiber({ id: 31, circuit_id: "", path_label: "", origin_patch: "13" }),
];

const jumpers = [{
  id: 1,
  location_id: 3,
  location_name: "Waterfront FDH-07",
  a_panel_id: 2,
  a_port: 4,
  a_rack: "C1",
  a_panel: "P1",
  b_panel_id: 2,
  b_port: 8,
  b_rack: "C1",
  b_panel: "P1",
  connector_type: "LC/UPC",
  length_feet: 3,
  notes: "",
  path_id: 1,
  path_label: "ETC TEST 1",
  created_at: "",
  updated_at: "",
}];

const groups = groupFiberRecords(hops, panels, jumpers);
assert.equal(groups.length, 4, "labeled hops collapse, unlabeled rows stay separate");

const etc = groups.find((group) => group.label === "ETC TEST 1");
assert.ok(etc);
assert.equal(etc.fibers.length, 2);
assert.equal(etc.aFiber.id, 11);
assert.equal(etc.aLocation, "Harborview CO handoff");
assert.equal(etc.zLocation, "City Hall demarc");
assert.equal(etc.aLocationName, "Harborview CO-01");
assert.equal(etc.zLocationName, "City Hall");
assert.equal(etc.patchCount, 2);

const ports = orderedGroupPorts(etc.fibers, panels, jumpers, etc.label);
assert.deepEqual(ports.map((port) => `${port.locationId}:${port.patch}`), ["1:02", "3:04", "3:08", "5:03"]);
assert.equal(patchCountForPorts(ports), 2);

const emptyFilters = {
  q: "",
  locationId: "",
  rack: "",
  panel: "",
  patch: "",
  sheathId: "",
  fiberNumber: "",
  status: "",
  circuit: "",
  service: "",
};

assert.equal(groupMatchesFilters(etc, { ...emptyFilters, q: "city hall" }, [], [], jumpers, panels), true);
assert.equal(groupMatchesFilters(etc, { ...emptyFilters, q: "no-such-hop" }, [], [], jumpers, panels), false);
assert.equal(groupMatchesFilters(etc, { ...emptyFilters, locationId: "5" }, [], [], jumpers, panels), true);
assert.equal(groupMatchesFilters(etc, { ...emptyFilters, rack: "B1" }, [], [], jumpers, panels), true);
assert.equal(groupMatchesFilters(etc, { ...emptyFilters, panel: "P1", patch: "03" }, [], [], jumpers, panels), true);
assert.equal(groupMatchesFilters(etc, { ...emptyFilters, fiberNumber: "8" }, [], [], jumpers, panels), true);
assert.equal(groupMatchesFilters(etc, { ...emptyFilters, patch: "08" }, [], [], jumpers, panels), true);
assert.equal(groupMatchesFilters(etc, { ...emptyFilters, locationId: "1" }, [], [], jumpers, panels), true);

const solo = groups.find((group) => group.label === "SOLO-1");
assert.equal(solo.patchCount, 1);
assert.equal(groupMatchesFilters(solo, { ...emptyFilters, q: "city hall" }, [], [], jumpers, panels), false);

const report = buildCircuitExport(
  {
    locations: [
      { id: 1, name: "Harborview CO-01" },
      { id: 3, name: "Waterfront FDH-07" },
      { id: 5, name: "City Hall" },
    ],
    panels,
    fibers: etc.fibers,
    ties: [],
    jumpers,
    sheaths: [],
    maps: [],
  },
  { fiberId: etc.aFiber.id, label: "ETC TEST 1" },
);
assert.ok(report);
assert.equal(report.a_location, "Harborview CO-01");
assert.equal(report.z_location, "City Hall");
assert.equal(report.rows[0].location, "Harborview CO-01");
assert.equal(report.rows[0].panel_name, "Harborview CO handoff");
assert.equal(report.rows[report.rows.length - 1].location, "City Hall");
assert.equal(report.rows[report.rows.length - 1].panel_name, "City Hall demarc");

const typed = groupFiberRecords(
  etc.fibers.map((fiber) => ({ ...fiber, circuit_type: "Ethernet", circuit_speed: "10G" })),
  panels,
  jumpers,
).find((group) => group.label === "ETC TEST 1");
assert.equal(typed?.circuitType, "Ethernet");
assert.equal(typed?.circuitSpeed, "10G");
assert.equal(groupMatchesFilters(typed, { ...emptyFilters, q: "10g" }, [], [], jumpers, panels), true);
assert.equal(groupMatchesFilters(typed, { ...emptyFilters, q: "ethernet" }, [], [], jumpers, panels), true);

const served = groupFiberRecords(
  etc.fibers.map((fiber) => ({ ...fiber, services: ["Internet", "Phone"] })),
  panels,
  jumpers,
).find((group) => group.label === "ETC TEST 1");
assert.deepEqual(served?.services, ["Internet", "Phone"]);
assert.equal(groupMatchesFilters(served, { ...emptyFilters, q: "phone" }, [], [], jumpers, panels), true);
assert.equal(groupMatchesFilters(served, { ...emptyFilters, service: "Internet" }, [], [], jumpers, panels), true);
assert.equal(groupMatchesFilters(served, { ...emptyFilters, service: "Cable TV" }, [], [], jumpers, panels), false);

console.log("fiber group tests passed");
