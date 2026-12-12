import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  LOCAL_CONNECTION_ENV,
  PLACEHOLDER_LOCAL_CONNECTION_STRING,
  bindingFromUnknown,
  hasHyperdrive,
  hyperdriveFromEnv,
  LOCAL_PREVIEW_ENV,
  readHyperdriveBinding,
  resetHyperdriveForTests,
  resolveHasHyperdrive,
  setHasHyperdriveForTests,
  setHyperdriveBindingForTests,
} from "./hyperdrive";

afterEach(() => {
  resetHyperdriveForTests();
});

describe("Hyperdrive binding detection", () => {
  it("is fail-closed in node:test without an explicit inject", async () => {
    assert.equal(hasHyperdrive(), false);
    assert.equal(await resolveHasHyperdrive(), false);
    assert.equal(await readHyperdriveBinding(), null);
    assert.equal(process.env.NODE_TEST_CONTEXT != null, true);
    assert.equal(bindingFromUnknown(undefined), null);
    assert.equal(bindingFromUnknown({}), null);
    assert.equal(bindingFromUnknown({ connectionString: "" }), null);
    assert.equal(bindingFromUnknown({ connectionString: "   " }), null);
    assert.equal(hyperdriveFromEnv(null), null);
    assert.equal(hyperdriveFromEnv({ HYPERDRIVE: { connectionString: "" } }), null);
  });

  it("accepts only a non-empty connectionString on HYPERDRIVE then PREVIEW", () => {
    assert.deepEqual(bindingFromUnknown({ connectionString: "postgresql://db.example:5432/postgres" }), {
      connectionString: "postgresql://db.example:5432/postgres",
    });
    assert.deepEqual(
      hyperdriveFromEnv({
        HYPERDRIVE: { connectionString: "postgresql://prod" },
        HYPERDRIVE_PREVIEW: { connectionString: "postgresql://preview" },
      }),
      { connectionString: "postgresql://prod" },
    );
    assert.deepEqual(
      hyperdriveFromEnv({
        HYPERDRIVE_PREVIEW: { connectionString: "postgresql://preview" },
      }),
      { connectionString: "postgresql://preview" },
    );
  });

  it("treats the wrangler.jsonc loopback placeholder as no binding", async () => {
    const wrangler = await import("node:fs").then((fs) =>
      fs.readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"),
    );
    const placeholders = [...wrangler.matchAll(/"localConnectionString":\s*"([^"]+)"/g)].map(
      (m) => m[1],
    );
    assert.equal(placeholders.length > 0, true);
    for (const value of placeholders) {
      assert.equal(value, PLACEHOLDER_LOCAL_CONNECTION_STRING);
    }
    const placeholder = { connectionString: PLACEHOLDER_LOCAL_CONNECTION_STRING };
    assert.equal(bindingFromUnknown(placeholder), null);
    assert.equal(bindingFromUnknown({ connectionString: ` ${PLACEHOLDER_LOCAL_CONNECTION_STRING} ` }), null);
    assert.equal(hyperdriveFromEnv({ HYPERDRIVE: placeholder, HYPERDRIVE_PREVIEW: placeholder }), null);
    assert.deepEqual(
      hyperdriveFromEnv({
        HYPERDRIVE: placeholder,
        HYPERDRIVE_PREVIEW: { connectionString: "postgresql://preview" },
      }),
      { connectionString: "postgresql://preview" },
    );
  });

  it("a *.hyperdrive.local host is no binding only with PITCHKIT_LOCAL_PREVIEW=1 (local previews)", () => {
    assert.equal(process.env[LOCAL_PREVIEW_ENV], undefined, "node:test never has the local-preview flag");
    // What `wrangler dev` / the OpenNext preview hands the Worker for our wrangler.jsonc entry.
    const proxied = "postgres://postgres:postgres@c7aff156c5044a19873884834ca5126e.hyperdrive.local:5432/postgres?sslmode=disable";
    // Deployed shape: same host form, the origin's user and database, any password.
    const deployed = "postgres://postgres:Zk3v9q2LmN8xT4w@0123456789abcdef0123456789abcdef.hyperdrive.local:5432/postgres?sslmode=disable";

    // Without the flag (every deployed Worker): always bound, whatever the credentials.
    for (const value of [proxied, deployed]) {
      assert.deepEqual(bindingFromUnknown({ connectionString: value }), { connectionString: value });
      assert.deepEqual(hyperdriveFromEnv({ HYPERDRIVE: { connectionString: value } }), { connectionString: value });
      assert.deepEqual(
        hyperdriveFromEnv({ HYPERDRIVE: { connectionString: value }, PITCHKIT_LOCAL_PREVIEW: "0" }),
        { connectionString: value },
      );
    }

    // With the flag (local preview): the proxy host is no binding → KV + seed.
    assert.equal(bindingFromUnknown({ connectionString: proxied }, true), null);
    assert.equal(
      hyperdriveFromEnv({
        HYPERDRIVE: { connectionString: proxied },
        HYPERDRIVE_PREVIEW: { connectionString: proxied },
        PITCHKIT_LOCAL_PREVIEW: "1",
      }),
      null,
    );
    // A non-proxy host is still a binding with the flag.
    assert.deepEqual(bindingFromUnknown({ connectionString: "postgresql://db.example:5432/postgres" }, true), {
      connectionString: "postgresql://db.example:5432/postgres",
    });
    // The raw placeholder (#88) is no binding either way.
    assert.equal(bindingFromUnknown({ connectionString: PLACEHOLDER_LOCAL_CONNECTION_STRING }), null);
    assert.equal(bindingFromUnknown({ connectionString: PLACEHOLDER_LOCAL_CONNECTION_STRING }, true), null);
  });

  it("PITCHKIT_LOCAL_PREVIEW is never a deployed var", async () => {
    const fs = await import("node:fs");
    const wrangler = fs.readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
    assert.doesNotMatch(wrangler, /PITCHKIT_LOCAL_PREVIEW/);
    const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { scripts: Record<string, string> };
    assert.match(pkg.scripts.preview, /opennextjs-cloudflare preview --var PITCHKIT_LOCAL_PREVIEW:1/);
    assert.doesNotMatch(pkg.scripts.deploy, /PITCHKIT_LOCAL_PREVIEW/);
  });

  it("ignores HYPERDRIVE_LOCAL_CONNECTION_STRING inside node:test", async () => {
    const previous = process.env[LOCAL_CONNECTION_ENV];
    process.env[LOCAL_CONNECTION_ENV] = "postgresql://should-not-leak";
    try {
      assert.equal(await readHyperdriveBinding(), null);
      assert.equal(await resolveHasHyperdrive(), false);
    } finally {
      if (previous === undefined) {
        delete process.env[LOCAL_CONNECTION_ENV];
      } else {
        process.env[LOCAL_CONNECTION_ENV] = previous;
      }
    }
  });

  it("turns on only when a binding or flag is injected", async () => {
    setHyperdriveBindingForTests({ connectionString: "postgresql://injected" });
    assert.equal(hasHyperdrive(), true);
    assert.equal(await resolveHasHyperdrive(), true);
    assert.deepEqual(await readHyperdriveBinding(), { connectionString: "postgresql://injected" });

    resetHyperdriveForTests();
    setHasHyperdriveForTests(true);
    assert.equal(hasHyperdrive(), true);
    assert.equal(await resolveHasHyperdrive(), true);
    assert.equal(await readHyperdriveBinding(), null);

    setHasHyperdriveForTests(false);
    assert.equal(hasHyperdrive(), false);
  });
});
