import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { CLIENT_USER_FIELDS, toClientUser, type User } from "./schema";

const SECRET_FIELDS = ["token_encrypted", "refresh_encrypted", "token_expires_at", "ig_user_id", "consent_index", "id"];

function pages(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return pages(path);
    return /\.(tsx|ts)$/.test(name) ? [path] : [];
  });
}

describe("client user props", () => {
  it("toClientUser keeps only the fields the UI reads — no token or id", () => {
    const user: User = {
      id: "00000000-0000-4000-8000-000000000009",
      ig_user_id: "1789",
      handle: "noor",
      name: "Noor",
      avatar_r2_key: null,
      followers: 18_400,
      media_count: 10,
      token_encrypted: "CIPHERTEXT-ACCESS",
      refresh_encrypted: "CIPHERTEXT-REFRESH",
      token_expires_at: "2027-01-01T00:00:00.000Z",
      connected_at: "2026-09-14T00:00:00.000Z",
      disconnected_at: null,
      consent_index: false,
      ig_account_type: "MEDIA_CREATOR",
      disclosure_version: 1,
    };
    const projected = toClientUser(user);
    assert.deepEqual(Object.keys(projected).sort(), [...CLIENT_USER_FIELDS].sort());
    for (const field of SECRET_FIELDS) assert.equal(field in projected, false, field);
    assert.doesNotMatch(JSON.stringify(projected), /CIPHERTEXT/);
  });

  it("server pages hand client components toClientUser(...), never a User row", () => {
    const offenders: string[] = [];
    for (const file of pages(join(process.cwd(), "app"))) {
      const text = readFileSync(file, "utf8");
      if (/^"use client"/.test(text)) continue;
      for (const match of text.matchAll(/\buser=\{([^}]*)\}/g)) {
        if (!/^toClientUser\(/.test(match[1]!.trim())) offenders.push(`${file}: user={${match[1]}}`);
      }
    }
    assert.deepEqual(offenders, []);
  });
});
