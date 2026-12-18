import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EMPTY_LOCATION, withAdmin1, withCity, withCountry, type LocationValue } from "./location-value";

const US = { code: "US", name: "United States" };
const IL = { id: "US.IL", name: "Illinois" };
const SPRINGFIELD = { id: 4250542, name: "Springfield", admin1_id: "US.IL", admin1_name: "Illinois" };
const full: LocationValue = { country: US, admin1: IL, city: SPRINGFIELD };

describe("location value rules", () => {
  it("clearing the country (empty text + leave, or Clear country) clears State and City", () => {
    assert.deepEqual(withCountry(full, null), EMPTY_LOCATION);
  });

  it("another country clears State and City; the same country keeps them", () => {
    assert.deepEqual(withCountry(full, { code: "CA", name: "Canada" }), { country: { code: "CA", name: "Canada" }, admin1: null, city: null });
    assert.equal(withCountry(full, US), full);
  });

  it("clearing or changing the State clears City; the same State keeps it", () => {
    assert.deepEqual(withAdmin1(full, null), { country: US, admin1: null, city: null });
    assert.deepEqual(withAdmin1(full, { id: "US.MO", name: "Missouri" }), { country: US, admin1: { id: "US.MO", name: "Missouri" }, city: null });
    assert.equal(withAdmin1(full, IL), full);
  });

  it("clearing the City keeps Country and State", () => {
    assert.deepEqual(withCity(full, null), { country: US, admin1: IL, city: null });
  });

  it("a city picked with no State fills the State from the city", () => {
    assert.deepEqual(withCity({ country: US, admin1: null, city: null }, SPRINGFIELD), full);
  });
});

describe("location field visibility", async () => {
  const { admin1FieldShown, showOldText } = await import("./location-value");
  it("State field: hidden for zero or one admin1, shown while loading and for two or more", () => {
    assert.equal(admin1FieldShown(0), false);
    assert.equal(admin1FieldShown(1), false);
    assert.equal(admin1FieldShown(2), true);
    assert.equal(admin1FieldShown(null), true);
  });
  it("'You had …' only while the lists can load and nothing is picked", () => {
    assert.equal(showOldText("Austin, TX", EMPTY_LOCATION, false), true);
    assert.equal(showOldText("Austin, TX", EMPTY_LOCATION, true), false);
    assert.equal(showOldText("Austin, TX", full, false), false);
    assert.equal(showOldText(null, EMPTY_LOCATION, false), false);
  });
});

describe("location scroll room", async () => {
  const { locationRoom, trimRoom } = await import("./location-value");
  it("desktop with room below: nothing", () => {
    assert.deepEqual(locationRoom({ fieldTop: 400, fieldBottom: 444, bodyTop: 132, visibleBottom: 1000, viewportHeight: 1000, scrollRoomBelow: 0, coarse: false }), { raise: 0, spacer: 0 });
  });
  it("mouse, list would not fit: raise only as far as the list needs, spacer only for what scrolling can't give", () => {
    // Field bottom 644 + 12 + 240 + 12 = 908 against a 760 viewport → raise 148; the body can scroll 100 more.
    assert.deepEqual(locationRoom({ fieldTop: 600, fieldBottom: 644, bodyTop: 132, visibleBottom: 760, viewportHeight: 760, scrollRoomBelow: 100, coarse: false }), { raise: 148, spacer: 48 });
  });
  it("touch: the list must end above the keyboard line (60% of 844 = 506); never a full window", () => {
    // 516 + 264 = 780 → raise 274, all of it spacer (the body is at its maximum scroll).
    const room = locationRoom({ fieldTop: 472, fieldBottom: 516, bodyTop: 56, visibleBottom: 844, viewportHeight: 844, scrollRoomBelow: 0, coarse: true });
    assert.deepEqual(room, { raise: 274, spacer: 274 });
    // A field near the top already clears the keyboard: nothing.
    assert.deepEqual(locationRoom({ fieldTop: 150, fieldBottom: 194, bodyTop: 56, visibleBottom: 844, viewportHeight: 844, scrollRoomBelow: 0, coarse: true }), { raise: 0, spacer: 0 });
    // Only as far as needed (1108 − 506 = 602), and never past the header (800 − 68 = 732).
    assert.equal(locationRoom({ fieldTop: 800, fieldBottom: 844, bodyTop: 56, visibleBottom: 844, viewportHeight: 844, scrollRoomBelow: 0, coarse: true }).raise, 602);
    assert.equal(locationRoom({ fieldTop: 300, fieldBottom: 1000, bodyTop: 56, visibleBottom: 844, viewportHeight: 844, scrollRoomBelow: 0, coarse: true }).raise, 232);
  });
  it("leaving: only the spacer below the screen goes, the rest as the person scrolls up", () => {
    assert.equal(trimRoom(404, 100), 304);
    assert.equal(trimRoom(404, 500), 0);
    assert.equal(trimRoom(0, 0), 0);
  });
});
