import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  LOCAL_CONNECTION_ENV,
  PLACEHOLDER_LOCAL_CONNECTION_STRING,
  bindingFromUnknown,
  hasHyperdrive,
  hyperdriveFromEnv,
  isLocalProxyOfPlaceholder,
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

  it("treats workerd's local proxy of the placeholder as no binding, but not a deployed Hyperdrive string", () => {
    // What `wrangler dev` / the OpenNext preview hands the Worker for our wrangler.jsonc entry.
    const proxied = "postgres://postgres:postgres@c7aff156c5044a19873884834ca5126e.hyperdrive.local:5432/postgres?sslmode=disable";
    assert.equal(isLocalProxyOfPlaceholder(proxied), true);
    assert.equal(bindingFromUnknown({ connectionString: proxied }), null);
    assert.equal(hyperdriveFromEnv({ HYPERDRIVE: { connectionString: proxied }, HYPERDRIVE_PREVIEW: { connectionString: proxied } }), null);
    // Deployed Workers also get a *.hyperdrive.local host, with generated credentials: still a binding.
    const deployed = "postgresql://3f1c0d2e9a8b4c7d6e5f4a3b2c1d0e9f:a1b2c3d4e5f60718293a4b5c6d7e8f90@0123456789abcdef0123456789abcdef.hyperdrive.local:5432/bf225442516d44f599e083b72df886cd?sslmode=disable";
    assert.equal(isLocalProxyOfPlaceholder(deployed), false);
    assert.deepEqual(bindingFromUnknown({ connectionString: deployed }), { connectionString: deployed });
    // A real local Postgres behind a proxy with other credentials is a binding.
    assert.equal(isLocalProxyOfPlaceholder("postgres://me:secret@abc.hyperdrive.local:5432/postgres"), false);
    assert.equal(isLocalProxyOfPlaceholder("not a url"), false);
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
