import type { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import type { Pool } from "pg";
import { getPool } from "../lib/db";
import { getCaller, getAppUserForCaller, requireCallerGroup, requireRole } from "../lib/auth";
import { ok, created, badRequest, notFound, forbidden, serverError, corsOptions, noContent, withCorsForOrigin } from "../lib/response";
import { randomBytes } from "crypto";
import { sendInviteEmail } from "../lib/email";
import { deleteCognitoUser } from "../auth/cognito";
import { buildAdminPreviewLookups, pickOrderByColumn } from "../lib/adminDbPreview";

function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

function generateInviteKey(): string {
  return randomBytes(12).toString("base64url").toUpperCase().slice(0, 16);
}

type PendingInviteConflict = { contract_id: string; agency_name: string | null };

/** Unused invite = generated_keys entry with email, is_used false (or missing). */
async function findUnusedPendingInviteForEmail(
  pool: Pool,
  normalizedEmail: string,
  excludeContractId?: string | null,
): Promise<PendingInviteConflict | null> {
  if (excludeContractId) {
    const { rows } = await pool.query(
      `SELECT c.contract_id, c.agency_name
       FROM contracts c,
            jsonb_array_elements(COALESCE(c.generated_keys, '[]'::jsonb)) AS elem
       WHERE c.contract_id <> $2
         AND NULLIF(btrim(elem->>'email'), '') IS NOT NULL
         AND lower(btrim(elem->>'email')) = $1
         AND COALESCE((elem->>'is_used')::boolean, false) = false
       LIMIT 1`,
      [normalizedEmail, excludeContractId],
    );
    return (rows[0] as PendingInviteConflict) ?? null;
  }
  const { rows } = await pool.query(
    `SELECT c.contract_id, c.agency_name
     FROM contracts c,
          jsonb_array_elements(COALESCE(c.generated_keys, '[]'::jsonb)) AS elem
     WHERE NULLIF(btrim(elem->>'email'), '') IS NOT NULL
       AND lower(btrim(elem->>'email')) = $1
       AND COALESCE((elem->>'is_used')::boolean, false) = false
     LIMIT 1`,
    [normalizedEmail],
  );
  return (rows[0] as PendingInviteConflict) ?? null;
}

export async function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    const method = event.httpMethod;
    const resource = event.resource;
    const origin = event.headers?.origin ?? event.headers?.Origin;

    if (method === "OPTIONS") return withCorsForOrigin(corsOptions(), origin);

    // Contracts
    if (method === "GET" && resource === "/contracts") return withCorsForOrigin(await listContracts(event), origin);
    if (method === "POST" && resource === "/contracts") return withCorsForOrigin(await createContract(event), origin);
    if (method === "GET" && resource === "/contracts/{id}") return withCorsForOrigin(await getContract(event), origin);
    if (method === "PUT" && resource === "/contracts/{id}") return withCorsForOrigin(await updateContract(event), origin);
    if (method === "POST" && resource === "/contracts/{id}/invite") return withCorsForOrigin(await inviteUser(event), origin);
    if (method === "GET" && resource === "/contracts/{id}/invites") return withCorsForOrigin(await listPendingInvites(event), origin);
    if (method === "DELETE" && resource === "/contracts/{id}/invites") return withCorsForOrigin(await revokeInvite(event), origin);

    // Users
    if (method === "GET" && resource === "/users") return withCorsForOrigin(await listUsers(event), origin);
    if (method === "GET" && resource === "/users/{id}") return withCorsForOrigin(await getUser(event), origin);
    if (method === "GET" && resource === "/users/{id}/shift-map") return withCorsForOrigin(await getUserShiftMap(event), origin);
    if (method === "DELETE" && resource === "/users/{id}") return withCorsForOrigin(await deleteAppUser(event), origin);

    // Ambulances
    if (method === "GET" && resource === "/ambulances") return withCorsForOrigin(await listAmbulances(event), origin);
    if (method === "POST" && resource === "/ambulances") return withCorsForOrigin(await createAmbulance(event), origin);
    if (method === "PUT" && resource === "/ambulances/{id}") return withCorsForOrigin(await updateAmbulance(event), origin);

    // Telemetry
    if (method === "POST" && resource === "/ambulances/{id}/telemetry") return withCorsForOrigin(await postTelemetry(event), origin);

    // DB Browser (admin-only)
    if (method === "GET" && resource === "/admin/db/tables") return withCorsForOrigin(await listDbTables(event), origin);
    if (method === "GET" && resource === "/admin/db/tables/{name}") return withCorsForOrigin(await getDbTablePreview(event), origin);

    return withCorsForOrigin(notFound("Route not found"), origin);
  } catch (err) {
    console.error("AdminFunction error", err);
    const origin = event.headers?.origin ?? event.headers?.Origin;
    return withCorsForOrigin(serverError(), origin);
  }
}

// ── helpers ─────────────────────────────────────────────────

async function requirePrivileged(event: APIGatewayProxyEvent) {
  const caller = getCaller(event);
  if (!caller) return null;
  // Prefer fast role gate from JWT claims (no DB call needed to reject hospital/driver).
  // But allow fallback to DB role checks when groups are missing (e.g. legacy users,
  // or when Cognito group sync is temporarily unavailable from a VPC without NAT).
  const hasPrivilegedClaim = requireCallerGroup(caller, "admin", "manager");
  if (!hasPrivilegedClaim) {
    const user = await getAppUserForCaller(caller);
    if (!user || !requireRole(user, "admin", "manager")) return null;
    return user;
  }

  const user = await getAppUserForCaller(caller);
  if (!user || !requireRole(user, "admin", "manager")) return null;
  return user;
}

async function requireAdmin(event: APIGatewayProxyEvent) {
  const caller = getCaller(event);
  if (!caller) return null;
  if (!requireCallerGroup(caller, "admin")) return null;
  const user = await getAppUserForCaller(caller);
  if (!user || !requireRole(user, "admin")) return null;
  return user;
}

function assertSafeIdentifier(name: string): string | null {
  // Only allow simple identifiers to avoid SQL injection in dynamic SELECT * queries.
  // Most of our tables are snake_case, but this also allows CamelCase.
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) return null;
  return name;
}

// ── DB Browser ───────────────────────────────────────────────

async function listDbTables(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const user = await requireAdmin(event);
  if (!user) return forbidden();

  const { rows: tableRows } = await getPool().query(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = 'public'
       AND table_type = 'BASE TABLE'
     ORDER BY table_name`,
  );

  const names = tableRows.map((r) => r.table_name as string);

  const { rows: colRows } = await getPool().query(
    `SELECT table_name, column_name
     FROM information_schema.columns
     WHERE table_schema = 'public'
     ORDER BY table_name, ordinal_position`,
  );

  const columnsByTable: Record<string, string[]> = {};
  for (const r of colRows) {
    const t = r.table_name as string;
    const c = r.column_name as string;
    (columnsByTable[t] ??= []).push(c);
  }

  return ok({
    tables: names.map((name) => ({
      name,
      columns: columnsByTable[name] ?? [],
    })),
  });
}

async function getDbTablePreview(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const user = await requireAdmin(event);
  if (!user) return forbidden();

  const rawName = event.pathParameters?.name ?? "";
  const name = assertSafeIdentifier(rawName);
  if (!name) return badRequest("Invalid table name");

  const limitRaw = event.queryStringParameters?.limit;
  const limit = Math.max(1, Math.min(200, Number(limitRaw ?? 30) || 30));

  // Confirm table exists in public schema (prevents selecting arbitrary identifiers).
  const { rows: exists } = await getPool().query(
    `SELECT 1
     FROM information_schema.tables
     WHERE table_schema = 'public'
       AND table_type = 'BASE TABLE'
       AND table_name = $1
     LIMIT 1`,
    [name],
  );
  if (exists.length === 0) return notFound("Table not found");

  const { rows: colRows } = await getPool().query(
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = $1
     ORDER BY ordinal_position`,
    [name],
  );
  const columns = colRows.map((r) => r.column_name as string);

  const orderCol = pickOrderByColumn(columns);
  const orderSql = orderCol ? ` ORDER BY "${orderCol}" DESC NULLS LAST` : "";

  // Identifier is validated above; still quote it to handle reserved words.
  const sql = `SELECT * FROM "${name}"${orderSql} LIMIT $1`;
  const { rows } = await getPool().query(sql, [limit]);

  const lookups = await buildAdminPreviewLookups(getPool(), name, columns, rows as Record<string, unknown>[]);

  return ok({ name, columns, rows, limit, orderBy: orderCol, lookups });
}

// ── Contracts ───────────────────────────────────────────────

async function listContracts(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const user = await requirePrivileged(event);
  if (!user) return forbidden();

  let query: string;
  let params: unknown[];

  if (user.userType === "admin") {
    query = `SELECT * FROM contracts ORDER BY created_at DESC`;
    params = [];
  } else {
    query = `SELECT * FROM contracts WHERE contract_id = $1`;
    params = [user.contractId];
  }

  const { rows } = await getPool().query(query, params);
  return ok(rows);
}

async function createContract(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const caller = getCaller(event);
  if (!caller) return forbidden();
  if (!requireCallerGroup(caller, "admin")) return forbidden();
  const user = await getAppUserForCaller(caller);
  if (!user || !requireRole(user, "admin")) return forbidden();

  const body = JSON.parse(event.body ?? "{}");
  const { agencyName, pricePerAmbulance, startDate, endDate, maxUsers, mainContactEmail } = body;
  if (!agencyName) return badRequest("agencyName is required");
  if (!mainContactEmail) return badRequest("mainContactEmail is required");

  const pool = getPool();
  const mainEmailNorm = String(mainContactEmail).trim().toLowerCase();
  const pendingElsewhere = await findUnusedPendingInviteForEmail(pool, mainEmailNorm, null);
  if (pendingElsewhere) {
    return badRequest(
      `This email already has a pending invite (${pendingElsewhere.agency_name ?? pendingElsewhere.contract_id}). Revoke that invite before using it as a contract main contact.`,
    );
  }

  const managerKey = generateInviteKey();
  const generatedKeys = [
    {
      key: managerKey,
      user_type: "manager",
      email: mainContactEmail,
      is_used: false,
      created_at: new Date().toISOString(),
    },
  ];

  const { rows } = await pool.query(
    `INSERT INTO contracts (agency_name, price_per_ambulance, start_date, end_date, max_users, generated_keys, main_contact_user_id)
     VALUES ($1, $2, $3, $4, $5, $6, NULL)
     RETURNING *`,
    [
      agencyName,
      pricePerAmbulance ?? null,
      startDate ?? null,
      endDate ?? null,
      maxUsers ?? null,
      JSON.stringify(generatedKeys),
    ],
  );

  const webUrl = process.env.WEB_APP_URL ?? "https://localhost:5173";
  const webBase = trimTrailingSlash(webUrl);
  const signupLink = `${webBase}/signup?key=${encodeURIComponent(managerKey)}&email=${encodeURIComponent(
    String(mainContactEmail),
  )}`;

  let emailSent = false;
  let emailError: string | null = null;
  try {
    emailSent = await sendInviteEmail({
      to: String(mainContactEmail),
      userType: "manager",
      signupLink,
    });
  } catch (err) {
    console.error("Failed to send contract-created invite email", {
      email: mainContactEmail,
      contractId: rows[0]?.contract_id,
      err: err instanceof Error ? err.message : String(err),
    });
    // Don't block contract creation if SES is misconfigured; return key for manual sharing.
    emailError = err instanceof Error ? err.message : String(err);
  }

  return created({
    contract: rows[0],
    inviteKey: managerKey,
    inviteEmail: mainContactEmail,
    emailSent,
    emailError,
  });
}

async function getContract(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const user = await requirePrivileged(event);
  if (!user) return forbidden();

  const id = event.pathParameters?.id;
  const { rows } = await getPool().query(
    `SELECT * FROM contracts WHERE contract_id = $1`,
    [id],
  );
  if (rows.length === 0) return notFound("Contract not found");

  if (user.userType !== "admin" && rows[0].contract_id !== user.contractId) {
    return forbidden();
  }
  return ok(rows[0]);
}

async function updateContract(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const caller = getCaller(event);
  if (!caller) return forbidden();
  const user = await getAppUserForCaller(caller);
  if (!user || !requireRole(user, "admin")) return forbidden();

  const id = event.pathParameters?.id;
  const body = JSON.parse(event.body ?? "{}");

  const sets: string[] = [];
  const params: unknown[] = [];
  let idx = 1;

  const fields: [string, unknown][] = [
    ["agency_name", body.agencyName],
    ["price_per_ambulance", body.pricePerAmbulance],
    ["start_date", body.startDate],
    ["end_date", body.endDate],
    ["max_users", body.maxUsers],
  ];

  for (const [col, val] of fields) {
    if (val !== undefined) {
      sets.push(`${col} = $${idx++}`);
      params.push(val);
    }
  }

  if (sets.length === 0) return badRequest("No fields to update");

  params.push(id);
  const { rowCount } = await getPool().query(
    `UPDATE contracts SET ${sets.join(", ")} WHERE contract_id = $${idx}`,
    params,
  );

  if (rowCount === 0) return notFound("Contract not found");
  return ok({ updated: true });
}

// ── POST /contracts/:id/invite ──────────────────────────────
// Admin or manager (for their own contract) can invite a new user.
// Body: { "email": "driver@example.com", "userType": "driver" | "manager" }

async function inviteUser(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const caller = getCaller(event);
  if (!caller) return forbidden();
  const user = await getAppUserForCaller(caller);
  if (!user) return forbidden();

  const contractId = event.pathParameters?.id;

  if (user.userType === "manager" && user.contractId !== contractId) {
    return forbidden("You can only invite users to your own contract");
  }
  if (!requireRole(user, "admin", "manager")) return forbidden();

  const body = JSON.parse(event.body ?? "{}");
  const email: string | undefined = body.email;
  const inviteUserType: string | undefined = body.userType;

  if (!email) return badRequest("email is required");
  if (!inviteUserType || !["manager", "driver"].includes(inviteUserType)) {
    return badRequest('userType must be "manager" or "driver"');
  }
  const role = inviteUserType as "manager" | "driver";

  if (!contractId) return badRequest("contract id is required");

  const pool = getPool();
  const emailNorm = email.trim().toLowerCase();
  const pendingOnOtherContract = await findUnusedPendingInviteForEmail(pool, emailNorm, contractId);
  if (pendingOnOtherContract) {
    return badRequest(
      `This email already has a pending invite on another contract (${pendingOnOtherContract.agency_name ?? pendingOnOtherContract.contract_id}). Revoke that invite or use the existing key before inviting here.`,
    );
  }

  const { rows: contractRows } = await pool.query(
    `SELECT * FROM contracts WHERE contract_id = $1`,
    [contractId],
  );
  if (contractRows.length === 0) return notFound("Contract not found");
  const contract = contractRows[0];

  if (contract.max_users != null && contract.current_num_users >= contract.max_users) {
    return badRequest("Contract has reached maximum users");
  }

  type KeyEntry = { key: string; email: string; is_used: boolean; user_type?: string };
  const existingKeys = (contract.generated_keys ?? []) as KeyEntry[];
  const alreadyInvited = existingKeys.find(
    (k) => k.email?.toLowerCase() === email.toLowerCase() && !k.is_used,
  );
  if (alreadyInvited) {
    const existingRole = alreadyInvited.user_type;
    if (existingRole && existingRole !== role) {
      return badRequest(
        `An unused ${existingRole} invite already exists for this email. Share that key or remove it before creating a ${role} invite.`,
      );
    }

    const existingKey = alreadyInvited.key;
    const webUrl = process.env.WEB_APP_URL ?? "https://localhost:5173";
    const webBase = trimTrailingSlash(webUrl);
    const signupLink = `${webBase}/signup?key=${encodeURIComponent(existingKey)}&email=${encodeURIComponent(email)}`;

    let emailSent = false;
    let emailError: string | null = null;
    try {
      emailSent = await sendInviteEmail({
        to: email,
        userType: role,
        signupLink,
      });
    } catch (err) {
      console.error("Failed to send invite email (reused key)", {
        email,
        userType: role,
        contractId,
        err: err instanceof Error ? err.message : String(err),
      });
      emailError = err instanceof Error ? err.message : String(err);
    }

    return created({
      inviteKey: existingKey,
      email,
      userType: role,
      contractId,
      emailSent,
      emailError,
      reusedExistingInvite: true,
    });
  }

  const newKey = generateInviteKey();
  const newEntry = {
    key: newKey,
    user_type: role,
    email,
    is_used: false,
    created_at: new Date().toISOString(),
  };

  const updatedKeys = [...existingKeys, newEntry];
  await pool.query(
    `UPDATE contracts SET generated_keys = $1 WHERE contract_id = $2`,
    [JSON.stringify(updatedKeys), contractId],
  );

  const webUrl = process.env.WEB_APP_URL ?? "https://localhost:5173";
  const webBase = trimTrailingSlash(webUrl);
  const signupLink = `${webBase}/signup?key=${encodeURIComponent(newKey)}&email=${encodeURIComponent(email)}`;

  let emailSent = false;
  let emailError: string | null = null;
  try {
    emailSent = await sendInviteEmail({
      to: email,
      userType: role,
      signupLink,
    });
  } catch (err) {
    console.error("Failed to send invite email", {
      email,
      userType: role,
      contractId,
      err: err instanceof Error ? err.message : String(err),
    });
    // Do not fail invite creation if email delivery is misconfigured.
    // The caller still gets the invite key and can share the link manually.
    emailError = err instanceof Error ? err.message : String(err);
  }

  return created({
    inviteKey: newKey,
    email,
    userType: role,
    contractId,
    emailSent,
    emailError,
  });
}

type InviteKeyEntry = {
  key: string;
  email?: string;
  user_type?: string;
  is_used: boolean;
  created_at?: string;
};

// ── GET /contracts/:id/invites ──────────────────────────────

async function listPendingInvites(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const user = await requirePrivileged(event);
  if (!user) return forbidden();

  const contractId = event.pathParameters?.id;
  if (!contractId) return badRequest("contract id is required");

  if (user.userType === "manager" && user.contractId !== contractId) {
    return forbidden("You can only view invites for your own contract");
  }

  const { rows } = await getPool().query(`SELECT generated_keys FROM contracts WHERE contract_id = $1`, [contractId]);
  if (rows.length === 0) return notFound("Contract not found");

  const keys = (rows[0].generated_keys ?? []) as InviteKeyEntry[];
  const pending = keys
    .filter((k) => k && typeof k.key === "string" && !k.is_used)
    .map((k) => ({
      key: k.key,
      email: k.email ?? null,
      userType: k.user_type ?? null,
      createdAt: k.created_at ?? null,
    }));

  return ok({ invites: pending });
}

// ── DELETE /contracts/:id/invites  body: { "key": "..." } ────

async function revokeInvite(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const user = await requirePrivileged(event);
  if (!user) return forbidden();

  const contractId = event.pathParameters?.id;
  if (!contractId) return badRequest("contract id is required");

  if (user.userType === "manager" && user.contractId !== contractId) {
    return forbidden("You can only revoke invites on your own contract");
  }

  let body: { key?: string };
  try {
    body = JSON.parse(event.body ?? "{}");
  } catch {
    return badRequest("Invalid JSON body");
  }
  const key: string | undefined = body.key;
  if (!key || typeof key !== "string") return badRequest("key is required");

  const pool = getPool();
  const { rows } = await pool.query(`SELECT generated_keys FROM contracts WHERE contract_id = $1`, [contractId]);
  if (rows.length === 0) return notFound("Contract not found");

  const keys = (rows[0].generated_keys ?? []) as InviteKeyEntry[];
  const entry = keys.find((k) => k.key === key);
  if (!entry) return notFound("Invite key not found on this contract");
  if (entry.is_used) {
    return badRequest("Cannot revoke an invite that has already been used; remove the user instead");
  }

  const nextKeys = keys.filter((k) => k.key !== key);
  await pool.query(`UPDATE contracts SET generated_keys = $1 WHERE contract_id = $2`, [
    JSON.stringify(nextKeys),
    contractId,
  ]);

  return noContent();
}

// ── Users ───────────────────────────────────────────────────

async function listUsers(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const user = await requirePrivileged(event);
  if (!user) return forbidden();

  let query: string;
  let params: unknown[];

  if (user.userType === "admin") {
    query = `SELECT user_id, name, email, user_type, contract_id, hospital_id, created_at
             FROM users ORDER BY created_at DESC LIMIT 200`;
    params = [];
  } else {
    query = `SELECT user_id, name, email, user_type, contract_id, hospital_id, created_at
             FROM users WHERE contract_id = $1 ORDER BY created_at DESC`;
    params = [user.contractId];
  }

  const { rows } = await getPool().query(query, params);
  return ok(rows);
}

async function getUser(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const user = await requirePrivileged(event);
  if (!user) return forbidden();

  const id = event.pathParameters?.id;
  const { rows } = await getPool().query(
    `SELECT user_id, name, email, user_type, contract_id, hospital_id, created_at
     FROM users WHERE user_id = $1`,
    [id],
  );
  if (rows.length === 0) return notFound("User not found");

  const target = rows[0];
  if (user.userType === "manager" && target.contract_id !== user.contractId) {
    return forbidden();
  }

  return ok(target);
}

// ── GET /users/:id/shift-map ────────────────────────────────
// Manager/admin-only view for historical shift map overlays:
// shifts, routes, telemetry pings, and referenced hospitals/geofences.
async function getUserShiftMap(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const actor = await requirePrivileged(event);
  if (!actor) return forbidden();

  const userId = event.pathParameters?.id;
  if (!userId) return badRequest("user id is required");

  const pool = getPool();
  const { rows: targetRows } = await pool.query(
    `SELECT user_id, name, email, user_type, contract_id
     FROM users WHERE user_id = $1`,
    [userId],
  );
  if (targetRows.length === 0) return notFound("User not found");
  const target = targetRows[0] as {
    user_id: string;
    name: string | null;
    email: string;
    user_type: string;
    contract_id: string | null;
  };

  if (actor.userType === "manager" && target.contract_id !== actor.contractId) {
    return forbidden("You can only view users on your own contract");
  }

  const shiftIdParam = (
    event.queryStringParameters?.shiftId ??
    event.queryStringParameters?.shift_id ??
    ""
  ).trim();
  const maxShifts = Math.max(
    1,
    Math.min(200, Number(event.queryStringParameters?.limitShifts ?? 30) || 30),
  );

  /** When shiftId is omitted: return only shift list for pickers (no routes/telemetry/hospitals). */
  if (!shiftIdParam) {
    const { rows: shifts } = await pool.query(
      `SELECT s.shift_id, s.user_id, s.ambulance_id, s.start_time, s.end_time,
              a.vehicle_number, a.contract_id
       FROM shifts s
       LEFT JOIN ambulances a ON a.ambulance_id = s.ambulance_id
       WHERE s.user_id = $1
       ORDER BY s.start_time DESC
       LIMIT $2`,
      [userId, maxShifts],
    );

    return ok({
      user: {
        user_id: target.user_id,
        name: target.name,
        email: target.email,
        user_type: target.user_type,
        contract_id: target.contract_id,
      },
      shifts,
      routes: [],
      telemetry: [],
      hospitals: [],
    });
  }

  const { rows: shiftPick } = await pool.query(
    `SELECT s.shift_id, s.user_id, s.ambulance_id, s.start_time, s.end_time,
            a.vehicle_number, a.contract_id
     FROM shifts s
     LEFT JOIN ambulances a ON a.ambulance_id = s.ambulance_id
     WHERE s.shift_id = $1::uuid AND s.user_id = $2`,
    [shiftIdParam, userId],
  );
  if (shiftPick.length === 0) return notFound("Shift not found for this user");

  const picked = shiftPick[0] as {
    shift_id: string;
    contract_id: string | null;
  };
  if (
    actor.userType === "manager" &&
    typeof picked.contract_id === "string" &&
    picked.contract_id &&
    picked.contract_id !== actor.contractId
  ) {
    return forbidden("Shift is not on your contract");
  }

  const shifts = shiftPick;

  const routeRes = await pool.query(
    `SELECT r.route_id, r.shift_id, r.ambulance_id, r.hospital_specialty,
            r.navigating_to_hospital_id, r.arrival_hospital_id,
            r.start_travel_time, r.end_travel_time, r.dropped_off_patient_time,
            r.created_at,
            ST_Y(r.start_location::geometry) AS start_lat,
            ST_X(r.start_location::geometry) AS start_lng,
            CASE
              WHEN r.end_travel_time IS NOT NULL AND r.dropped_off_patient_time IS NOT NULL
              THEN GREATEST(0, ROUND(EXTRACT(EPOCH FROM (r.dropped_off_patient_time - r.end_travel_time)) / 60.0)::int)
              ELSE NULL
            END AS offload_minutes
     FROM routes r
     WHERE r.shift_id = $1::uuid
     ORDER BY r.created_at ASC`,
    [shiftIdParam],
  );
  const routes = routeRes.rows as Record<string, unknown>[];

  const telemetryRes = await pool.query(
    `SELECT t.telemetry_id, t.ambulance_id,
            ST_Y(t.location::geometry) AS lat,
            ST_X(t.location::geometry) AS lng,
            t.recorded_at,
            s.shift_id
     FROM ambulance_telemetry t
     JOIN shifts s
       ON s.ambulance_id = t.ambulance_id
      AND t.recorded_at >= s.start_time
      AND (s.end_time IS NULL OR t.recorded_at <= s.end_time)
     WHERE s.shift_id = $1::uuid
     ORDER BY t.recorded_at ASC`,
    [shiftIdParam],
  );
  const telemetry = telemetryRes.rows as Record<string, unknown>[];

  const hospitalIds = new Set<string>();
  for (const r of routes) {
    const nav = r.navigating_to_hospital_id;
    const arr = r.arrival_hospital_id;
    if (typeof nav === "string" && nav) hospitalIds.add(nav);
    if (typeof arr === "string" && arr) hospitalIds.add(arr);
  }

  let hospitals: Record<string, unknown>[] = [];
  if (hospitalIds.size > 0) {
    const hospitalRes = await pool.query(
      `SELECT h.hospital_id, h.hospital_name, h.geofence_radius_meters,
              ROUND(h.er_wall_time_minutes)::int AS er_wall_time_minutes,
              ST_Y(h.location::geometry) AS lat,
              ST_X(h.location::geometry) AS lng
       FROM hospitals h
       WHERE h.hospital_id = ANY($1::uuid[])`,
      [[...hospitalIds]],
    );
    hospitals = hospitalRes.rows as Record<string, unknown>[];
  }

  return ok({
    user: {
      user_id: target.user_id,
      name: target.name,
      email: target.email,
      user_type: target.user_type,
      contract_id: target.contract_id,
    },
    shifts,
    routes,
    telemetry,
    hospitals,
  });
}

// ── DELETE /users/:id ───────────────────────────────────────
// Removes DB user (and dependent rows), strips matching invite keys from contract JSON,
// decrements contract user count, and deletes the Cognito user by email.

async function deleteAppUser(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const caller = getCaller(event);
  if (!caller) return forbidden();
  const actor = await getAppUserForCaller(caller);
  if (!actor || !requireRole(actor, "admin", "manager")) return forbidden();

  const id = event.pathParameters?.id;
  if (!id) return badRequest("user id is required");

  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT user_id, cognito_sub, name, email, user_type, contract_id, hospital_id, generated_key
     FROM users WHERE user_id = $1`,
    [id],
  );
  if (rows.length === 0) return notFound("User not found");

  const target = rows[0] as {
    user_id: string;
    cognito_sub: string;
    name: string;
    email: string;
    user_type: string;
    contract_id: string | null;
    hospital_id: string | null;
    generated_key: string | null;
  };

  if (actor.userType === "manager") {
    if (target.user_type === "admin") return forbidden("Managers cannot delete admin users");
    if (target.contract_id !== actor.contractId) return forbidden("User is not on your contract");
  }

  if (target.cognito_sub === caller.sub) {
    return badRequest("You cannot delete your own account");
  }

  const email = target.email?.trim();
  if (!email) return badRequest("User has no email; cannot remove Cognito account");

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    await client.query(`UPDATE contracts SET main_contact_user_id = NULL WHERE main_contact_user_id = $1`, [
      target.user_id,
    ]);

    await client.query(`DELETE FROM routes WHERE shift_id IN (SELECT shift_id FROM shifts WHERE user_id = $1)`, [
      target.user_id,
    ]);
    await client.query(`DELETE FROM shifts WHERE user_id = $1`, [target.user_id]);

    if (target.contract_id) {
      await client.query(
        `UPDATE contracts SET current_num_users = GREATEST(0, current_num_users - 1) WHERE contract_id = $1`,
        [target.contract_id],
      );

      const { rows: cRows } = await client.query(`SELECT generated_keys FROM contracts WHERE contract_id = $1`, [
        target.contract_id,
      ]);
      if (cRows.length > 0) {
        const gk = (cRows[0].generated_keys ?? []) as InviteKeyEntry[];
        const emailLower = email.toLowerCase();
        const filtered = gk.filter((e) => (e.email?.toLowerCase() ?? "") !== emailLower);
        if (filtered.length !== gk.length) {
          await client.query(`UPDATE contracts SET generated_keys = $1 WHERE contract_id = $2`, [
            JSON.stringify(filtered),
            target.contract_id,
          ]);
        }
      }
    }

    const { rowCount } = await client.query(`DELETE FROM users WHERE user_id = $1`, [target.user_id]);
    if (!rowCount) {
      await client.query("ROLLBACK");
      return notFound("User not found");
    }

    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }

  let cognitoDeleted = true;
  try {
    await deleteCognitoUser(email);
  } catch (err) {
    cognitoDeleted = false;
    console.error("deleteCognitoUser failed after DB delete", {
      email,
      userId: target.user_id,
      err: err instanceof Error ? err.message : String(err),
    });
  }

  return ok({ deleted: true, cognitoDeleted });
}

// ── Ambulances ──────────────────────────────────────────────

async function listAmbulances(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const caller = getCaller(event);
  if (!caller) return forbidden();
  const user = await getAppUserForCaller(caller);
  if (!user) return forbidden();

  let query: string;
  let params: unknown[];

  if (user.userType === "admin") {
    query = `SELECT ambulance_id, contract_id, vehicle_number, status, last_update, created_at,
                    ST_Y(current_location::geometry) AS lat, ST_X(current_location::geometry) AS lng
             FROM ambulances ORDER BY vehicle_number`;
    params = [];
  } else {
    query = `SELECT ambulance_id, contract_id, vehicle_number, status, last_update, created_at,
                    ST_Y(current_location::geometry) AS lat, ST_X(current_location::geometry) AS lng
             FROM ambulances WHERE contract_id = $1 ORDER BY vehicle_number`;
    params = [user.contractId];
  }

  const { rows } = await getPool().query(query, params);
  return ok(rows);
}

async function createAmbulance(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const user = await requirePrivileged(event);
  if (!user) return forbidden();

  const body = JSON.parse(event.body ?? "{}");
  const { contractId, vehicleNumber } = body;
  if (!contractId || !vehicleNumber) return badRequest("contractId and vehicleNumber are required");

  const { rows } = await getPool().query(
    `INSERT INTO ambulances (contract_id, vehicle_number)
     VALUES ($1, $2)
     RETURNING ambulance_id, contract_id, vehicle_number, status, created_at`,
    [contractId, vehicleNumber],
  );
  return created(rows[0]);
}

async function updateAmbulance(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const caller = getCaller(event);
  if (!caller) return forbidden();
  const user = await getAppUserForCaller(caller);
  if (!user) return forbidden();

  const id = event.pathParameters?.id;
  const body = JSON.parse(event.body ?? "{}");

  const sets: string[] = [];
  const params: unknown[] = [];
  let idx = 1;

  if (body.status !== undefined) {
    sets.push(`status = $${idx++}`);
    params.push(body.status);
  }
  if (body.vehicleNumber !== undefined) {
    sets.push(`vehicle_number = $${idx++}`);
    params.push(body.vehicleNumber);
  }
  if (body.lat != null && body.lng != null) {
    sets.push(`current_location = ST_MakePoint($${idx++}, $${idx++})::geography`);
    params.push(body.lng, body.lat);
    sets.push(`last_update = now()`);
  }

  if (sets.length === 0) return badRequest("No fields to update");

  params.push(id);
  const { rowCount } = await getPool().query(
    `UPDATE ambulances SET ${sets.join(", ")} WHERE ambulance_id = $${idx}`,
    params,
  );
  if (rowCount === 0) return notFound("Ambulance not found");
  return ok({ updated: true });
}

// ── Telemetry ───────────────────────────────────────────────
// Only drivers with an active (un-ended) shift may post telemetry.
// Server-side rate limit: at most one point per ambulance every 30 seconds.

const TELEMETRY_MIN_INTERVAL_SECONDS = 30;

async function postTelemetry(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const caller = getCaller(event);
  if (!caller) return forbidden();
  const user = await getAppUserForCaller(caller);
  if (!user) return forbidden();

  if (user.userType !== "driver") {
    return forbidden("Only drivers can post telemetry");
  }

  const pool = getPool();
  const { rows: activeShifts } = await pool.query(
    `SELECT shift_id FROM shifts WHERE user_id = $1 AND end_time IS NULL LIMIT 1`,
    [user.userId],
  );
  if (activeShifts.length === 0) {
    return forbidden("You must be on an active shift to post telemetry");
  }

  const rawId = event.pathParameters?.id;
  let ambulanceId = rawId;
  if (rawId?.toLowerCase() === "self") {
    const { rows } = await pool.query(
      `SELECT ambulance_id FROM shifts WHERE user_id = $1 AND end_time IS NULL LIMIT 1`,
      [user.userId],
    );
    if (!rows[0]?.ambulance_id) {
      return badRequest("No ambulance linked to your active shift; start a shift with vehicleNumber");
    }
    ambulanceId = rows[0].ambulance_id as string;
  }
  if (!ambulanceId) return badRequest("ambulance id is required");

  const body = JSON.parse(event.body ?? "{}");
  const { lat, lng } = body;
  if (lat == null || lng == null) return badRequest("lat and lng are required");

  const { rows: recent } = await pool.query(
    `SELECT 1 FROM ambulance_telemetry
     WHERE ambulance_id = $1 AND recorded_at > now() - interval '${TELEMETRY_MIN_INTERVAL_SECONDS} seconds'
     LIMIT 1`,
    [ambulanceId],
  );
  if (recent.length > 0) {
    return badRequest("Telemetry too frequent – wait at least 30 seconds between pings");
  }

  await pool.query(
    `INSERT INTO ambulance_telemetry (ambulance_id, location, recorded_at)
     VALUES ($1, ST_MakePoint($3, $2)::geography, now())`,
    [ambulanceId, lat, lng],
  );

  await pool.query(
    `UPDATE ambulances SET current_location = ST_MakePoint($2, $1)::geography, last_update = now()
     WHERE ambulance_id = $3`,
    [lat, lng, ambulanceId],
  );

  return created({ recorded: true });
}
