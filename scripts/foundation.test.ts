import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import {
  buildPoolConfig,
  DatabaseConfigError,
  isDatabaseConfigured,
} from "../lib/db/config";
import { loadMigrations } from "./migrate";

test("isDatabaseConfigured returns false when DATABASE_URL is absent or blank", () => {
  assert.equal(isDatabaseConfigured({}), false);
  assert.equal(isDatabaseConfigured({ DATABASE_URL: "   " }), false);
  assert.equal(
    isDatabaseConfigured({
      DATABASE_URL: "postgresql://u:p@localhost:5432/db",
    }),
    true,
  );
});

test("buildPoolConfig throws a helpful error when DATABASE_URL is missing", () => {
  assert.throws(
    () => buildPoolConfig({}),
    (err: unknown) => {
      assert.ok(err instanceof DatabaseConfigError);
      assert.equal(err.code, "DATABASE_URL_MISSING");
      assert.match(err.message, /DATABASE_URL/);
      assert.match(err.message, /\.env\b(?!\.local)/);
      return true;
    },
  );
});

test("buildPoolConfig never leaks invalid DATABASE_URL values in error messages", () => {
  const secretValue = "not-a-url-secret-token-xyz";
  assert.throws(
    () => buildPoolConfig({ DATABASE_URL: secretValue }),
    (err: unknown) => {
      assert.ok(err instanceof DatabaseConfigError);
      assert.equal(err.code, "DATABASE_CONFIG_INVALID");
      assert.equal(err.message.includes(secretValue), false);
      return true;
    },
  );
});

test("buildPoolConfig preserves provider TLS URL params and applies overrides", () => {
  const withUrlSsl = buildPoolConfig({
    DATABASE_URL: "postgresql://u:p@db.example.com:5432/mess?sslmode=verify-full",
  });
  assert.equal(withUrlSsl.ssl, undefined);
  assert.equal(withUrlSsl.max, 10);

  const withDisableUrl = buildPoolConfig({
    DATABASE_URL: "postgresql://u:p@localhost:5432/mess?sslmode=disable",
  });
  assert.equal(withDisableUrl.ssl, false);

  const withEnvRequire = buildPoolConfig({
    DATABASE_URL: "postgresql://u:p@db.example.com:5432/mess",
    DATABASE_SSL: "require",
  });
  assert.deepEqual(withEnvRequire.ssl, { rejectUnauthorized: true });

  const withSelfSignedOverride = buildPoolConfig({
    DATABASE_URL: "postgresql://u:p@db.example.com:5432/mess?sslmode=require",
    DATABASE_SSL_REJECT_UNAUTHORIZED: "false",
  });
  assert.deepEqual(withSelfSignedOverride.ssl, { rejectUnauthorized: false });
});

test("loadMigrations discovers ordered SQL migrations including initial schema_migrations", () => {
  const migrationsDir = path.resolve(process.cwd(), "migrations");
  const migrations = loadMigrations(migrationsDir);
  assert.ok(migrations.length >= 1);
  assert.equal(migrations[0]?.version, "0001_init_schema_migrations");
  assert.match(
    migrations[0]?.sql ?? "",
    /CREATE TABLE IF NOT EXISTS schema_migrations/i,
  );
  assert.match(migrations[0]?.checksum ?? "", /^[a-f0-9]{64}$/);
});
