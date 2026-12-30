import { test } from "node:test";
import assert from "node:assert/strict";
import { dedupeHits, parseGoogle, parseNominatim, parsePhoton, withDistance } from "./placeSearch.ts";

test("Photon: a business keeps its name and gets a short address", () => {
  const r = parsePhoton({ features: [
    { geometry: { coordinates: [-82.1, 28.0] }, properties: { name: "Love's Travel Stop", housenumber: "1234", street: "US 27", city: "Lake Wales", state: "Florida", countrycode: "US" } },
    { geometry: { coordinates: [-79.0, 43.0] }, properties: { name: "Love's", city: "Buffalo", state: "New York", countrycode: "CA" } },
    { geometry: { coordinates: [-82.5, 27.9] }, properties: { street: "Main St", housenumber: "5", city: "Tampa", state: "FL", countrycode: "US" } },
  ] });
  assert.equal(r.length, 2, "a hit outside the US is left out");
  assert.equal(r[0].name, "Love's Travel Stop");
  assert.equal(r[0].sub, "1234 US 27, Lake Wales, FL");
  assert.equal(r[0].lat, 28.0); assert.equal(r[0].lon, -82.1);
  assert.equal(r[1].name, null, "an address has no business name");
  assert.equal(r[1].label, "5 Main St, Tampa, FL");
});

test("Google: name and address come across, bad coordinates don't", () => {
  const r = parseGoogle({ places: [
    { displayName: { text: "Pilot Travel Center" }, formattedAddress: "100 Exit Rd, Plant City, FL 33563, USA", location: { latitude: 28.0, longitude: -82.1 } },
    { displayName: { text: "Nowhere" }, formattedAddress: "x" },
  ] });
  assert.equal(r.length, 1);
  assert.equal(r[0].sub, "100 Exit Rd, Plant City, FL 33563");
  assert.equal(r[0].label, "Pilot Travel Center, 100 Exit Rd, Plant City, FL 33563");
});

test("Nominatim: a named place is split from its address; an address stays whole", () => {
  const r = parseNominatim([
    { lat: "28.1", lon: "-81.6", name: "Love's Travel Stop", display_name: "Love's Travel Stop, US 27, Lake Wales, Polk County, Florida, 33885, United States" },
    { lat: "27.9", lon: "-82.4", name: "", display_name: "100, Main Street, Tampa, Hillsborough County, Florida, 33602, United States" },
  ]);
  assert.equal(r[0].name, "Love's Travel Stop");
  assert.equal(r[0].sub, "US 27, Lake Wales, Florida, 33885");
  assert.equal(r[1].name, null);
  assert.equal(r[1].sub, "100, Main Street, Tampa, Florida, 33602");
});

test("the same spot from two places shows once", () => {
  const a = { lat: 28.00001, lon: -82.1, label: "A", name: null, sub: null }, b = { lat: 28.00002, lon: -82.1, label: "B", name: null, sub: null };
  assert.equal(dedupeHits([a, b]).length, 1);
});

test("the nearest match comes first, with its distance", () => {
  const near = { lat: 27.95, lon: -82.45 }; // Tampa
  const hits = [
    { lat: 34.9, lon: -82.0, label: "Chevron Terminal, Spartanburg, SC", name: "Chevron Terminal", sub: "Spartanburg, SC" },
    { lat: 27.9, lon: -82.4, label: "Chevron - Tampa Terminal, Tampa, FL", name: "Chevron - Tampa Terminal", sub: "Tampa, FL" },
  ];
  const r = withDistance(hits, near, true);
  assert.equal(r[0].name, "Chevron - Tampa Terminal");
  assert.ok(r[0].mi! < 10 && r[1].mi! > 400);
  assert.equal(withDistance(hits, near, false)[0].name, "Chevron Terminal", "order kept when asked not to reorder");
  assert.equal(withDistance(hits, null, true)[0].mi, undefined, "no distance without a starting point");
});
