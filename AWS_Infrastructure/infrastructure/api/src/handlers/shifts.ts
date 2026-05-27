import type { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { getPool } from "../lib/db";
import { getCaller, getAppUserForCaller, requireCallerGroup, requireRole } from "../lib/auth";
import { ok, created, badRequest, notFound, forbidden, serverError, corsOptions, withCorsForOrigin } from "../lib/response";

export async function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    const method = event.httpMethod;
    const resource = event.resource;
    const origin = event.headers?.origin ?? event.headers?.Origin;

    if (method === "OPTIONS") return withCorsForOrigin(corsOptions(), origin);
    if (method === "POST" && resource === "/shifts") return withCorsForOrigin(await createShift(event), origin);
    if (method === "GET" && resource === "/shifts") return withCorsForOrigin(await listShifts(event), origin);
    if (method === "GET" && resource === "/shifts/active") return withCorsForOrigin(await getActiveShift(event), origin);
    if (method === "GET" && resource === "/shifts/{id}") return withCorsForOrigin(await getShift(event), origin);
    if (method === "PUT" && resource === "/shifts/{id}") return withCorsForOrigin(await endShift(event), origin);

    return withCorsForOrigin(notFound("Route not found"), origin);
  } catch (err) {
    console.error("ShiftsFunction error", err);
    const origin = event.headers?.origin ?? event.headers?.Origin;
    return withCorsForOrigin(serverError(), origin);
  }
}

// ── POST /shifts ────────────────────────────────────────────
// Body: { vehicleNumber } — required. Creates an ambulance for the contract and links the shift.

async function createShift(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const caller = getCaller(event);
  if (!caller) return forbidden();
  if (!requireCallerGroup(caller, "driver")) return forbidden("Only drivers can start shifts");
  const user = await getAppUserForCaller(caller);
  if (!user) return forbidden();

  if (!requireRole(user, "driver")) {
    return forbidden("Only drivers can start shifts");
  }

  const body = JSON.parse(event.body ?? "{}");
  const vehicleNumber = typeof body.vehicleNumber === "string" ? body.vehicleNumber.trim() : "";
  if (!vehicleNumber) return badRequest("vehicleNumber is required");

  if (!user.contractId) {
    return badRequest("Driver must belong to a contract to start a shift");
  }

  const pool = getPool();
  const { rows: active } = await pool.query(
    `SELECT shift_id FROM shifts WHERE user_id = $1 AND end_time IS NULL LIMIT 1`,
    [user.userId],
  );
  if (active.length > 0) {
    return badRequest("You already have an active shift");
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: ambRows } = await client.query(
      `INSERT INTO ambulances (contract_id, vehicle_number)
       VALUES ($1, $2)
       RETURNING ambulance_id`,
      [user.contractId, vehicleNumber],
    );
    const ambulanceId = ambRows[0].ambulance_id as string;

    const { rows } = await client.query(
      `INSERT INTO shifts (user_id, start_time, ambulance_id)
       VALUES ($1, now(), $2)
       RETURNING shift_id, user_id, ambulance_id, start_time, end_time`,
      [user.userId, ambulanceId],
    );
    await client.query("COMMIT");
    return created(rows[0]);
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

// ── GET /shifts ─────────────────────────────────────────────

async function listShifts(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const caller = getCaller(event);
  if (!caller) return forbidden();
  const user = await getAppUserForCaller(caller);
  if (!user) return forbidden();

  const showAll = event.queryStringParameters?.all === "true";
  const isPrivileged = requireRole(user, "admin", "manager");

  let query: string;
  let params: unknown[];

  if (showAll && isPrivileged) {
    if (user.userType === "admin") {
      query = `SELECT s.shift_id, s.user_id, s.ambulance_id, u.name, s.start_time, s.end_time
               FROM shifts s JOIN users u ON u.user_id = s.user_id
               ORDER BY s.start_time DESC LIMIT 100`;
      params = [];
    } else {
      query = `SELECT s.shift_id, s.user_id, s.ambulance_id, u.name, s.start_time, s.end_time
               FROM shifts s JOIN users u ON u.user_id = s.user_id
               WHERE u.contract_id = $1
               ORDER BY s.start_time DESC LIMIT 100`;
      params = [user.contractId];
    }
  } else {
    query = `SELECT shift_id, user_id, ambulance_id, start_time, end_time
             FROM shifts WHERE user_id = $1
             ORDER BY start_time DESC LIMIT 50`;
    params = [user.userId];
  }

  const { rows } = await getPool().query(query, params);
  return ok(rows);
}

// ── GET /shifts/active ──────────────────────────────────────

async function getActiveShift(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const caller = getCaller(event);
  if (!caller) return forbidden();
  const user = await getAppUserForCaller(caller);
  if (!user) return forbidden();

  const { rows } = await getPool().query(
    `SELECT shift_id, user_id, ambulance_id, start_time, end_time
     FROM shifts WHERE user_id = $1 AND end_time IS NULL LIMIT 1`,
    [user.userId],
  );
  if (rows.length === 0) return notFound("No active shift");
  return ok(rows[0]);
}

// ── GET /shifts/:id ─────────────────────────────────────────

async function getShift(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const caller = getCaller(event);
  if (!caller) return forbidden();
  const user = await getAppUserForCaller(caller);
  if (!user) return forbidden();

  const id = event.pathParameters?.id;
  const { rows } = await getPool().query(
    `SELECT s.shift_id, s.user_id, s.ambulance_id, u.name, s.start_time, s.end_time
     FROM shifts s JOIN users u ON u.user_id = s.user_id
     WHERE s.shift_id = $1`,
    [id],
  );
  if (rows.length === 0) return notFound("Shift not found");

  const shift = rows[0];
  if (shift.user_id !== user.userId && !requireRole(user, "admin", "manager")) {
    return forbidden();
  }

  return ok(shift);
}

// ── PUT /shifts/:id ─────────────────────────────────────────
// Ends shift; deletes routes that still affect hospital load (suggestions orphaned via ON DELETE SET NULL).

async function endShift(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const caller = getCaller(event);
  if (!caller) return forbidden();
  const user = await getAppUserForCaller(caller);
  if (!user) return forbidden();

  const id = event.pathParameters?.id;

  const { rows: shiftRows } = await getPool().query(
    `SELECT s.shift_id, s.user_id, u.contract_id
     FROM shifts s JOIN users u ON u.user_id = s.user_id
     WHERE s.shift_id = $1`,
    [id],
  );
  if (shiftRows.length === 0) return notFound("Shift not found");

  const shift = shiftRows[0];
  const isOwner = shift.user_id === user.userId;
  const isContractManager = user.userType === "manager" && user.contractId === shift.contract_id;
  const isAdmin = user.userType === "admin";

  if (!isOwner && !isContractManager && !isAdmin) {
    return forbidden();
  }

  const body = JSON.parse(event.body ?? "{}");
  const endTime: string | null = body.endTime ?? null;

  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `DELETE FROM routes
       WHERE shift_id = $1 AND dropped_off_patient_time IS NULL`,
      [id],
    );
    const { rowCount, rows } = await client.query(
      `UPDATE shifts SET end_time = COALESCE($2, now())
       WHERE shift_id = $1 AND end_time IS NULL
       RETURNING shift_id, user_id, ambulance_id, start_time, end_time`,
      [id, endTime],
    );
    await client.query("COMMIT");
    if (rowCount === 0) return notFound("Shift not found or already ended");
    return ok(rows[0]);
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
