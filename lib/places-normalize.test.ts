import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isSearchableName, likePrefix, normalizePlaceSearch } from "./places-normalize";

describe("normalizePlaceSearch", () => {
  it("strips accents and case", () => {
    assert.equal(normalizePlaceSearch("São Paulo"), "sao paulo");
    assert.equal(normalizePlaceSearch("MONTRÉAL"), "montreal");
    assert.equal(normalizePlaceSearch("Ōsaka"), "osaka");
    assert.equal(normalizePlaceSearch("İstanbul"), "istanbul");
    assert.equal(normalizePlaceSearch("Zürich"), "zurich");
  });

  it("folds letters NFKD does not split", () => {
    assert.equal(normalizePlaceSearch("Straße"), "strasse");
    assert.equal(normalizePlaceSearch("Łódź"), "lodz");
    assert.equal(normalizePlaceSearch("Tromsø"), "tromso");
    assert.equal(normalizePlaceSearch("Æbeltoft"), "aebeltoft");
    assert.equal(normalizePlaceSearch("Reykjavík"), "reykjavik");
  });

  it("folds punctuation and space", () => {
    assert.equal(normalizePlaceSearch("Winston-Salem"), "winston salem");
    assert.equal(normalizePlaceSearch("St. Louis"), "st louis");
    assert.equal(normalizePlaceSearch("Coeur d’Alene"), "coeur dalene");
    assert.equal(normalizePlaceSearch("  New   York  "), "new york");
  });

  it("keeps only Latin spellings searchable", () => {
    assert.equal(isSearchableName("sao paulo"), true);
    assert.equal(isSearchableName(normalizePlaceSearch("Остин")), false);
    assert.equal(isSearchableName(normalizePlaceSearch("東京")), false);
    assert.equal(isSearchableName(""), false);
    assert.equal(isSearchableName("a".repeat(61)), false);
  });

  it("escapes LIKE wildcards in a prefix", () => {
    assert.equal(likePrefix("sao"), "sao%");
    assert.equal(likePrefix("a%b_c\\"), "a\\%b\\_c\\\\%");
  });
});
