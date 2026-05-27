import type { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { getPool } from "../lib/db";
import { getCaller, getAppUserForCaller } from "../lib/auth";
import { checkRequiredPublicTables } from "../lib/requiredSchema";
import { ok, created, badRequest, notFound, forbidden, serverError, corsOptions, withCorsForOrigin } from "../lib/response";
import { ensureUserInGroup } from "../auth/cognito";

const ENABLE_COGNITO_GROUP_SYNC = process.env.ENABLE_COGNITO_GROUP_SYNC === "true";

export async function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    const method = event.httpMethod;
    const resource = event.resource;
    const origin = event.headers?.origin ?? event.headers?.Origin;

    if (method === "OPTIONS") return withCorsForOrigin(corsOptions(), origin);
    if (method === "GET" && resource === "/health") {
      return withCorsForOrigin(ok({ status: "ok", timestamp: new Date().toISOString() }), origin);
    }

    if (method === "GET" && resource === "/health/database") {
      return withCorsForOrigin(await handleHealthDatabase(), origin);
    }

    if (method === "POST" && resource === "/auth/validate-key") {
      return withCorsForOrigin(await handleValidateKey(event), origin);
    }

    if (method === "POST" && resource === "/auth/register") {
      return withCorsForOrigin(await handleRegister(event), origin);
    }

    if (method === "GET" && resource === "/auth/me") {
      return withCorsForOrigin(await handleMe(event), origin);
    }

    return withCorsForOrigin(notFound("Route not found"), origin);
  } catch (err) {
    console.error("AuthFunction error", err);
    const origin = event.headers?.origin ?? event.headers?.Origin;
    return withCorsForOrigin(serverError(), origin);
  }
}

// ── GET /health/database  (public) ─────────────────────────

async function handleHealthDatabase(): Promise<APIGatewayProxyResult> {
  try {
    const pool = getPool();
    const check = await checkRequiredPublicTables(pool);
    return ok({
      ...check,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error("handleHealthDatabase", err);
    const message = err instanceof Error ? err.message : "Database check failed";
    return ok({ schemaOk: false, error: message, missingTables: [], presentTables: [] }, 503);
  }
}

// ── POST /auth/validate-key  (public) ───────────────────────
// Body: { "key": "A7B8-C9D0" }
// Returns the user_type and bound email associated with that key, or 400 if invalid.

async function handleValidateKey(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const body = JSON.parse(event.body ?? "{}");
  const key: string | undefined = body.key;
  if (!key) return badRequest("key is required");

  const pool = getPool();
  let rows: { contract_id: string; generated_keys: unknown }[];
  try {
    const result = await pool.query(
      `SELECT contract_id, generated_keys
       FROM contracts
       WHERE generated_keys @> $1::jsonb`,
      [JSON.stringify([{ key }])],
    );
    rows = result.rows;
  } catch (e: unknown) {
    const code = e && typeof e === "object" && "code" in e ? String((e as { code: unknown }).code) : "";
    if (code === "42P01") {
      console.error("handleValidateKey: missing relation", e);
      return ok(
        {
          error:
            "Database schema not applied (expected tables missing). Apply infrastructure/db/init.sql against this RDS instance.",
        },
        503,
      );
    }
    throw e;
  }

  if (rows.length === 0) return badRequest("Invalid key");

  const contract = rows[0];
  type KeyEntry = { key: string; user_type: string; email?: string; is_used: boolean };
  const entry = (contract.generated_keys as KeyEntry[]).find((k) => k.key === key);

  if (!entry) return badRequest("Invalid key");
  if (entry.is_used) return badRequest("Key already used");

  return ok({
    valid: true,
    userType: entry.user_type,
    email: entry.email ?? null,
    contractId: contract.contract_id,
  });
}

// ── POST /auth/register  (protected) ────────────────────────
// Body: { "key": "A7B8-C9D0", "name": "Jane Doe" }
// Creates the user row, marks the key as used, and returns the user record.
// Enforces: email match, single-use, max_users, and sets main_contact on first manager.

async function handleRegister(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const caller = getCaller(event);
  if (!caller) return badRequest("Missing auth claims");

  const existing = await getAppUserForCaller(caller);
  if (existing) {
    return withCorsForOrigin(
      {
        statusCode: 409,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          error: "User already registered",
          message: "This account is already registered. Please log in instead.",
          userId: existing.userId,
        }),
      },
      event.headers?.origin ?? event.headers?.Origin,
    );
  }

  const body = JSON.parse(event.body ?? "{}");
  const key: string | undefined = body.key;
  const name: string | undefined = body.name;
  if (!key || !name) return badRequest("key and name are required");

  const pool = getPool();

  const { rows: contractRows } = await pool.query(
    `SELECT contract_id, generated_keys, max_users, current_num_users
     FROM contracts
     WHERE generated_keys @> $1::jsonb`,
    [JSON.stringify([{ key }])],
  );

  if (contractRows.length === 0) return badRequest("Invalid key");

  const contract = contractRows[0];
  type KeyEntry = { key: string; user_type: string; email?: string; is_used: boolean };
  const keys = contract.generated_keys as KeyEntry[];
  const entry = keys.find((k) => k.key === key);
  if (!entry) return badRequest("Invalid key");
  if (entry.is_used) return badRequest("Key already used");

  // If the token has an email, it MUST match the invite key's bound email.
  // If the token is missing an email (common on some mobile tokens), we proceed
  // using the invite's email as the source of truth for the database record.
  if (entry.email && caller.email && entry.email.toLowerCase() !== caller.email.toLowerCase()) {
    return forbidden("This invite key is bound to a different email address");
  }

  const emailToRecord = caller.email || entry.email || "";
  if (!emailToRecord) return badRequest("No email address associated with this registration");

  if (contract.max_users != null && contract.current_num_users >= contract.max_users) {
    return badRequest("Contract has reached its maximum number of users");
  }

  const userType = entry.user_type;
  const contractId = userType === "admin" ? null : contract.contract_id;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const { rows: userRows } = await client.query(
      `INSERT INTO users (cognito_sub, name, email, user_type, generated_key, contract_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING user_id, cognito_sub, name, email, user_type, contract_id, hospital_id, created_at`,
      [caller.sub, name, emailToRecord, userType, key, contractId],
    );

    entry.is_used = true;
    await client.query(
      `UPDATE contracts SET generated_keys = $1, current_num_users = current_num_users + 1
       WHERE contract_id = $2`,
      [JSON.stringify(keys), contract.contract_id],
    );

    const newUser = userRows[0];

    // If this is the first manager registering under a contract whose
    // main_contact_user_id is still NULL, claim the main contact role.
    if (userType === "manager") {
      const { rows: contractCheck } = await client.query(
        `SELECT main_contact_user_id FROM contracts WHERE contract_id = $1`,
        [contract.contract_id],
      );
      if (contractCheck.length > 0 && contractCheck[0].main_contact_user_id == null) {
        await client.query(
          `UPDATE contracts SET main_contact_user_id = $1 WHERE contract_id = $2`,
          [newUser.user_id, contract.contract_id],
        );
      }
    }

    await client.query("COMMIT");
    // Optional during setup: do not block registration on Cognito reachability.
    // If group sync fails (timeouts / VPC egress issues), keep the DB user row and
    // let /auth/me or a later retry reconcile groups.
    if (ENABLE_COGNITO_GROUP_SYNC) {
      try {
        await ensureUserInGroup(emailToRecord, userType);
      } catch (err) {
        console.error("ensureUserInGroup failed in /auth/register", {
          email: caller.email,
          group: userType,
          err: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return created(newUser);
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

// ── GET /auth/me  (protected) ───────────────────────────────

async function handleMe(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const caller = getCaller(event);
  if (!caller) return badRequest("Missing auth claims");

  const user = await getAppUserForCaller(caller);
  if (!user) return notFound("User not registered – call POST /auth/register first");

  // Seeded users may exist in DB but not be assigned to a Cognito group yet.
  // Ensure group membership is correct only when enabled.
  if (ENABLE_COGNITO_GROUP_SYNC) {
    const emailForGroupSync = caller.email || user.email;
    try {
      if (emailForGroupSync) {
        await ensureUserInGroup(emailForGroupSync, user.userType);
      } else {
        console.warn("Skipping ensureUserInGroup in /auth/me: no email available in claims or DB", {
          userId: user.userId,
          group: user.userType,
        });
      }
    } catch (err) {
      // Do not fail /auth/me if Cognito is temporarily unreachable.
      console.error("ensureUserInGroup failed in /auth/me", {
        email: emailForGroupSync,
        group: user.userType,
        err: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Keep API response shape consistent with /auth/register and client expectations (snake_case).
  return ok({
    user_id: user.userId,
    cognito_sub: user.cognitoSub,
    name: user.name,
    email: user.email,
    user_type: user.userType,
    contract_id: user.contractId,
    hospital_id: user.hospitalId,
  });
}
