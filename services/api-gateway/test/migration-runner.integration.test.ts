import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import pg from "pg";
import type { PoolClient } from "pg";
import { runMigrations } from "../src/migration-runner.js";
import { hasEntitlement } from "../src/subscriptions.js";

const databaseUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const migrationsDir = process.env.DB_MIGRATIONS_DIR ?? resolve(process.cwd(), "../../database/schema");
const { Pool } = pg;

async function withIsolatedSchema(run: (client: PoolClient) => Promise<void>): Promise<void> {
  if (!databaseUrl) throw new Error("MIGRATION_TEST_DATABASE_URL is required for migration integration tests");
  const pool = new Pool({ connectionString: databaseUrl, max: 1 });
  const schema = `migration_test_${randomUUID().replaceAll("-", "")}`;
  const client = await pool.connect();
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query("SELECT set_config('search_path', $1, false)", [schema]);
    await run(client);
  } finally {
    await client.query("SELECT set_config('search_path', 'public', false)").catch(() => undefined);
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => undefined);
    client.release();
    await pool.end();
  }
}

test("fresh PostgreSQL database applies every migration and records the ledger", { skip: !databaseUrl }, async () => {
  await withIsolatedSchema(async client => {
    await runMigrations(client);
    const ledger = await client.query<{ version: string; checksum: string }>(
      "SELECT version, checksum FROM schema_migrations ORDER BY version"
    );
    assert.equal(ledger.rowCount, 11);
    assert.deepEqual(ledger.rows.map(row => row.version), [
      "001_initial.sql",
      "002_password_hash.sql",
      "003_auth_sessions.sql",
      "004_rate_limit_buckets.sql",
      "005_auth_session_metadata.sql",
      "006_email_action_tokens.sql",
      "007_auth_refresh_tokens.sql",
      "008_usage_records.sql",
      "009_model_pricing.sql",
      "010_subscription_foundation.sql",
      "011_conversation_organization.sql"
    ]);
    assert.ok(ledger.rows.every(row => /^[a-f0-9]{64}$/.test(row.checksum)));
    const tables = await client.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema()"
    );
    const names = new Set(tables.rows.map(row => row.table_name));
    for (const required of ["users", "conversations", "messages", "user_preferences", "auth_sessions", "rate_limit_buckets", "email_action_tokens", "auth_refresh_tokens", "usage_records", "model_pricing", "subscription_plans", "plan_entitlements", "user_subscriptions", "schema_migrations"]) {
      assert.ok(names.has(required), `missing table ${required}`);
    }
    const pricing = await client.query<{ model:string; version:string; currency:string; input_cost_per_million:string; cached_input_cost_per_million:string; output_cost_per_million:string }>(
      "SELECT model,version,currency,input_cost_per_million::text,cached_input_cost_per_million::text,output_cost_per_million::text FROM model_pricing WHERE provider='openai' ORDER BY model"
    );
    assert.equal(pricing.rowCount,2);
    assert.ok(pricing.rows.every(row=>row.version==="openai-standard-2026-12-10-v1"&&row.currency==="USD"));
    assert.ok(pricing.rows.every(row=>row.input_cost_per_million==="0.400000"&&row.cached_input_cost_per_million==="0.100000"&&row.output_cost_per_million==="1.600000"));
    const user = await client.query<{ id:string }>("INSERT INTO users(email,display_name,auth_provider) VALUES($1,$2,$3) RETURNING id",["subscription-user@adaai.test","Subscription User","password"]);
    assert.equal(await hasEntitlement(client,user.rows[0]!.id,"chat.access"),true,"new users receive the active free-plan chat entitlement");
    assert.equal(await hasEntitlement(client,user.rows[0]!.id,"unknown.capability"),false,"unconfigured entitlements fail closed");
    const restrictedPlan = await client.query<{ id:string }>("INSERT INTO subscription_plans(code,version,display_name) VALUES('restricted',1,'Restricted') RETURNING id");
    const restrictedUser = await client.query<{ id:string }>("INSERT INTO users(email,display_name,auth_provider) VALUES($1,$2,$3) RETURNING id",["restricted-user@adaai.test","Restricted User","password"]);
    await client.query("UPDATE user_subscriptions SET status='ended',ends_at=now() WHERE user_id=$1 AND status='active'",[restrictedUser.rows[0]!.id]);
    await client.query("INSERT INTO user_subscriptions(user_id,plan_id,status) VALUES($1,$2,'active')",[restrictedUser.rows[0]!.id,restrictedPlan.rows[0]!.id]);
    assert.equal(await hasEntitlement(client,restrictedUser.rows[0]!.id,"chat.access"),false,"a plan without a grant cannot use chat");
    await assert.rejects(client.query("UPDATE plan_entitlements SET value='false' WHERE entitlement_key='chat.access'"),/append-only/);
    const sessionColumns = await client.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'auth_sessions'"
    );
    const columns = new Set(sessionColumns.rows.map(row => row.column_name));
    for (const required of ["device_label", "device_type", "browser", "ip_hash"]) assert.ok(columns.has(required));
    const conversationColumns = await client.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'conversations'"
    );
    assert.ok(conversationColumns.rows.some(row => row.column_name === "is_pinned"));
    const userColumns = await client.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'users'"
    );
    assert.ok(userColumns.rows.some(row => row.column_name === "password_hash"));
    assert.ok(userColumns.rows.some(row => row.column_name === "email_verified_at"));
  });
});

test("upgrade of a legacy baseline preserves existing user data and applies only pending migrations", { skip: !databaseUrl }, async () => {
  await withIsolatedSchema(async client => {
    const baseline = await readFile(resolve(migrationsDir, "001_initial.sql"), "utf8");
    await client.query(baseline);
    const inserted = await client.query<{ id: string }>(
      "INSERT INTO users(email, display_name, auth_provider) VALUES ($1, $2, $3) RETURNING id",
      ["legacy-user@adaai.test", "Legacy User", "password"]
    );
    const userId = inserted.rows[0]!.id;

    await runMigrations(client);
    assert.equal(await hasEntitlement(client,userId,"chat.access"),true,"legacy accounts are backfilled onto the free plan");

    const preserved = await client.query<{ id: string; email: string; display_name: string }>(
      "SELECT id, email, display_name FROM users WHERE id = $1",
      [userId]
    );
    assert.deepEqual(preserved.rows[0], {
      id: userId,
      email: "legacy-user@adaai.test",
      display_name: "Legacy User"
    });
    const ledger = await client.query<{ version: string }>(
      "SELECT version FROM schema_migrations ORDER BY version"
    );
    assert.deepEqual(ledger.rows.map(row => row.version), [
      "001_initial.sql",
      "002_password_hash.sql",
      "003_auth_sessions.sql",
      "004_rate_limit_buckets.sql",
      "005_auth_session_metadata.sql",
      "006_email_action_tokens.sql",
      "007_auth_refresh_tokens.sql",
      "008_usage_records.sql",
      "009_model_pricing.sql",
      "010_subscription_foundation.sql",
      "011_conversation_organization.sql"
    ]);
    const columns = await client.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'auth_sessions'"
    );
    const sessionColumns = new Set(columns.rows.map(row => row.column_name));
    for (const required of ["device_label", "device_type", "browser", "ip_hash"]) assert.ok(sessionColumns.has(required));
  });
});

test("versioned OpenAI USD pricing calculates only fully reported supported usage", { skip: !databaseUrl }, async () => {
  await withIsolatedSchema(async client => {
    await runMigrations(client);
    const user = await client.query<{ id:string }>("INSERT INTO users(email,display_name,auth_provider) VALUES($1,$2,$3) RETURNING id", ["pricing-user@adaai.test","Pricing User","password"]);
    const conversation = await client.query<{ id:string }>("INSERT INTO conversations(user_id,title) VALUES($1,$2) RETURNING id",[user.rows[0]!.id,"Pricing test"]);
    const messages = await client.query<{ id:string;content:string }>("INSERT INTO messages(conversation_id,role,content) VALUES($1,'assistant','priced'),($1,'assistant','unknown-provider'),($1,'assistant','missing-cache') RETURNING id,content",[conversation.rows[0]!.id]);
    for (const [content,provider,cachedTokens,requestId] of [["priced","openai",4,"priced"],["unknown-provider","other-provider",0,"unknown-provider"],["missing-cache","openai",null,"missing-cache"]] as const) {
      await client.query(
        `INSERT INTO usage_records(user_id,conversation_id,assistant_message_id,provider,model,prompt_tokens,cached_prompt_tokens,completion_tokens,total_tokens,request_id,latency_ms,outcome)
         VALUES($1,$2,$3,$4,'gpt-4.1-mini',10,$5,3,13,$6,20,'completed')`,
        [user.rows[0]!.id,conversation.rows[0]!.id,messages.rows.find(row=>row.content===content)!.id,provider,cachedTokens,requestId]
      );
    }
    const records = await client.query<{ provider:string; request_id:string; pricing_version:string|null; currency:string|null; cost:string|null }>(
      `SELECT u.provider,u.request_id,p.version AS pricing_version,u.cost_currency AS currency,u.estimated_cost::text AS cost
       FROM usage_records u LEFT JOIN model_pricing p ON p.id=u.pricing_version_id`
    );
    const openai = records.rows.find(row=>row.request_id==="priced");
    assert.equal(openai?.pricing_version,"openai-standard-2026-12-10-v1");
    assert.equal(openai?.currency,"USD");
    assert.equal(openai?.cost,"0.000007600000");
    assert.equal(records.rows.find(row=>row.request_id==="unknown-provider")?.cost,null,"unconfigured providers must not receive a guessed rate");
    assert.equal(records.rows.find(row=>row.request_id==="missing-cache")?.cost,null,"unknown cached-token detail must suppress cost estimation");
    await assert.rejects(client.query("UPDATE model_pricing SET input_cost_per_million=0 WHERE provider='openai' AND model='gpt-4.1-mini'"),/append-only/);
  });
});




