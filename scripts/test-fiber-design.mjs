import assert from "node:assert/strict";
import {
  buildFiberDesign,
  cableCountLabel,
  connectorLabel,
  designRows,
  designSubtitle,
  pppLabel,
  wrapSiteName,
} from "../src/lib/fiberDesign.ts";

assert.equal(pppLabel("2", "2", "84"), "PPP 2-2-84");
assert.equal(pppLabel("", "Panel 8", "Port 84"), "PPP 8-84");
assert.equal(pppLabel("A2", "P1", "01"), "PPP A2-P1-1");
assert.equal(connectorLabel("LC/UPC"), "LC-UPC");
assert.equal(cableCountLabel([144]), "144F");
assert.equal(cableCountLabel([48, 144]), "48F+144F");
assert.equal(designSubtitle({ circuitType: "Ethernet", circuitSpeed: "10G", services: ["Internet", "Phone"] }), "ETHERNET · 10G · INTERNET, PHONE");
assert.equal(designSubtitle({ zLocation: "City Hall" }), "CITY HALL");
assert.deepEqual(wrapSiteName("Harborview CO-01"), ["HARBORVIEW CO-01"]);
assert.deepEqual(wrapSiteName("Philadelphia Church WC39"), ["PHILADELPHIA", "CHURCH WC39"]);
assert.deepEqual(designRows(3), [[0, 1, 2]]);
assert.deepEqual(designRows(6), [[0, 1, 2, 3, 4], [5]]);

const panels = [
  { id: 1, location_id: 1, location_name: "Harborview CO-01", rack: "A1", panel: "P1", port_count: 24, connector_type: "LC/UPC", fiber_destination: "" },
  { id: 2, location_id: 3, location_name: "Waterfront FDH-07", rack: "C1", panel: "P1", port_count: 24, connector_type: "SC/APC", fiber_destination: "" },
  { id: 3, location_id: 5, location_name: "City Hall", rack: "B1", panel: "P1", port_count: 12, connector_type: "LC/UPC", fiber_destination: "" },
];
const locations = [
  { id: 1, name: "Harborview CO-01", site_type: "Central Office" },
  { id: 3, name: "Waterfront FDH-07", site_type: "Fiber Cabinet" },
  { id: 5, name: "City Hall", site_type: "Building" },
];
const sheaths = [
  { id: 9, cable_id: "HV-BB-144", fiber_count: 144, fiber_counts: [144], route: [] },
];

function fiber(partial) {
  return {
    id: 1,
    circuit_id: "ETC TEST 1",
    path_label: "ETC TEST 1",
    customer_id: "",
    fiber_type: "SMF OS2",
    connector_type: "LC/UPC",
    status: "Active",
    notes: "",
    origin_location_id: 1,
    origin_rack: "A1",
    origin_panel: "P1",
    origin_patch: "03",
    sheath_id: 9,
    sheath_fiber_number: 12,
    term_location_id: 3,
    term_rack: "C1",
    term_panel: "P1",
    term_patch: "04",
    term_sheath_fiber_number: 12,
    path_hops: [],
    path_id: 1,
    circuit_type: "Ethernet",
    circuit_speed: "10G",
    services: ["Internet"],
    origin_location_name: "Harborview CO-01",
    term_location_name: "Waterfront FDH-07",
    cable_id: "HV-BB-144",
    ...partial,
  };
}

const single = buildFiberDesign(
  { locations, panels, fibers: [fiber({})], ties: [], jumpers: [], sheaths, maps: [], splitters: [] },
  { label: "ETC TEST 1" },
);
assert.equal(single.sites.length, 2);
assert.equal(single.sites[0].outgoing.ppp, "PPP A1-P1-3");
assert.equal(single.sites[0].outgoing.fiber, "FIBER 12");
assert.equal(single.sites[0].outgoing.connector, "LC-UPC");
assert.equal(single.sites[0].cableToNext, "144F");
const tiedOnly = buildFiberDesign(
  {
    locations,
    panels,
    fibers: [fiber({ sheath_id: null, cable_id: null })],
    ties: [{
      id: 4,
      sheath_id: null,
      cable_id: null,
      fiber_count: 24,
      fiber_counts: [24],
      a_panel_id: 1,
      b_panel_id: 2,
    }],
    jumpers: [],
    sheaths,
    maps: [],
    splitters: [],
  },
  { label: "ETC TEST 1" },
);
assert.equal(tiedOnly.sites[0].cableToNext, "24F");
assert.equal(single.sites[1].incoming.ppp, "PPP C1-P1-4");
assert.equal(single.sites[1].incoming.connector, "SC-APC");
assert.equal(single.subtitle, "ETHERNET · 10G · INTERNET");

const jumpers = [{
  id: 1,
  location_id: 3,
  location_name: "Waterfront FDH-07",
  a_panel_id: 2,
  a_port: 4,
  a_rack: "C1",
  a_panel: "P1",
  b_panel_id: 2,
  b_port: 5,
  b_rack: "C1",
  b_panel: "P1",
  connector_type: "SC/APC",
  path_label: "ETC TEST 1",
}];
const hops = [
  fiber({ id: 11, term_patch: "04" }),
  fiber({
    id: 12,
    origin_location_id: 3,
    origin_location_name: "Waterfront FDH-07",
    origin_rack: "C1",
    origin_panel: "P1",
    origin_patch: "05",
    sheath_fiber_number: 7,
    term_location_id: 5,
    term_location_name: "City Hall",
    term_rack: "B1",
    term_panel: "P1",
    term_patch: "02",
    term_sheath_fiber_number: 7,
  }),
];
const pass = buildFiberDesign(
  { locations, panels, fibers: hops, ties: [], jumpers, sheaths, maps: [], splitters: [] },
  { fiberId: 11, label: "ETC TEST 1" },
);
assert.equal(pass.sites.length, 3);
assert.equal(pass.sites[1].name, "Waterfront FDH-07");
assert.equal(pass.sites[1].incoming.ppp, "PPP C1-P1-4");
assert.equal(pass.sites[1].outgoing.ppp, "PPP C1-P1-5");
assert.equal(pass.sites[1].through, "PATCH");
assert.equal(pass.sites[2].incoming.ppp, "PPP B1-P1-2");
assert.equal(pass.sites[0].outgoing.fiber, "FIBER 12");

console.log("fiber design tests passed");
