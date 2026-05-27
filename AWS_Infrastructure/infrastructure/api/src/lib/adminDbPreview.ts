import type { Pool } from "pg";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Maps column name -> { uuid string -> display label } */
export type LookupMaps = Record<string, Record<string, string>>;

function isUuidString(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

function collectUuidIds(rows: Record<string, unknown>[], column: string): string[] {
  const set = new Set<string>();
  for (const row of rows) {
    const v = row[column];
    if (isUuidString(v)) set.add(v);
  }
  return [...set];
}

async function mapByQuery(
  pool: Pool,
  sql: string,
  ids: string[],
  params: unknown[],
): Promise<Record<string, string>> {
  if (ids.length === 0) return {};
  const { rows } = await pool.query(sql, params);
  const out: Record<string, string> = {};
  for (const r of rows) {
    const id = String((r as { id: string }).id);
    const label = String((r as { label: string }).label ?? id);
    out[id] = label;
  }
  return out;
}

/**
 * Build friendly labels for FK UUID columns in admin table preview.
 * Keys are column names; values are id -> label for that column.
 */
export async function buildAdminPreviewLookups(
  pool: Pool,
  tableName: string,
  columns: string[],
  rows: Record<string, unknown>[],
): Promise<LookupMaps> {
  const lookups: LookupMaps = {};

  const add = (col: string, map: Record<string, string>) => {
    if (Object.keys(map).length === 0) return;
    lookups[col] = { ...(lookups[col] ?? {}), ...map };
  };

  if (rows.length === 0) return lookups;

  // users
  if (tableName === "users") {
    if (columns.includes("contract_id")) {
      const ids = collectUuidIds(rows, "contract_id");
      const map = await mapByQuery(
        pool,
        `SELECT contract_id::text AS id, COALESCE(agency_name, contract_id::text) AS label
         FROM contracts WHERE contract_id = ANY($1::uuid[])`,
        ids,
        [ids],
      );
      add("contract_id", map);
    }
    if (columns.includes("hospital_id")) {
      const ids = collectUuidIds(rows, "hospital_id");
      const map = await mapByQuery(
        pool,
        `SELECT hospital_id::text AS id, COALESCE(hospital_name, hospital_id::text) AS label
         FROM hospitals WHERE hospital_id = ANY($1::uuid[])`,
        ids,
        [ids],
      );
      add("hospital_id", map);
    }
  }

  // shifts
  if (tableName === "shifts") {
    if (columns.includes("user_id")) {
      const ids = collectUuidIds(rows, "user_id");
      const map = await mapByQuery(
        pool,
        `SELECT user_id::text AS id, COALESCE(NULLIF(TRIM(name), ''), email, user_id::text) AS label
         FROM users WHERE user_id = ANY($1::uuid[])`,
        ids,
        [ids],
      );
      add("user_id", map);
    }
    if (columns.includes("ambulance_id")) {
      const ids = collectUuidIds(rows, "ambulance_id");
      const map = await mapByQuery(
        pool,
        `SELECT ambulance_id::text AS id, COALESCE(vehicle_number, ambulance_id::text) AS label
         FROM ambulances WHERE ambulance_id = ANY($1::uuid[])`,
        ids,
        [ids],
      );
      add("ambulance_id", map);
    }
  }

  // routes
  if (tableName === "routes") {
    if (columns.includes("shift_id")) {
      const ids = collectUuidIds(rows, "shift_id");
      const map = await mapByQuery(
        pool,
        `SELECT s.shift_id::text AS id,
                COALESCE(NULLIF(TRIM(u.name), ''), u.email, 'Shift') || ' · ' || LEFT(s.shift_id::text, 8) AS label
         FROM shifts s
         LEFT JOIN users u ON u.user_id = s.user_id
         WHERE s.shift_id = ANY($1::uuid[])`,
        ids,
        [ids],
      );
      add("shift_id", map);
    }
    if (columns.includes("ambulance_id")) {
      const ids = collectUuidIds(rows, "ambulance_id");
      const map = await mapByQuery(
        pool,
        `SELECT ambulance_id::text AS id, COALESCE(vehicle_number, ambulance_id::text) AS label
         FROM ambulances WHERE ambulance_id = ANY($1::uuid[])`,
        ids,
        [ids],
      );
      add("ambulance_id", map);
    }
    for (const col of ["navigating_to_hospital_id", "arrival_hospital_id"] as const) {
      if (!columns.includes(col)) continue;
      const ids = collectUuidIds(rows, col);
      const map = await mapByQuery(
        pool,
        `SELECT hospital_id::text AS id, COALESCE(hospital_name, hospital_id::text) AS label
         FROM hospitals WHERE hospital_id = ANY($1::uuid[])`,
        ids,
        [ids],
      );
      add(col, map);
    }
  }

  // route_suggestions
  if (tableName === "route_suggestions") {
    if (columns.includes("route_id")) {
      const ids = collectUuidIds(rows, "route_id");
      const map = await mapByQuery(
        pool,
        `SELECT route_id::text AS id,
                'Route · ' || TO_CHAR(created_at, 'YYYY-MM-DD HH24:MI') || ' · ' || LEFT(route_id::text, 8) AS label
         FROM routes WHERE route_id = ANY($1::uuid[])`,
        ids,
        [ids],
      );
      add("route_id", map);
    }
    if (columns.includes("hospital_id")) {
      const ids = collectUuidIds(rows, "hospital_id");
      const map = await mapByQuery(
        pool,
        `SELECT hospital_id::text AS id, COALESCE(hospital_name, hospital_id::text) AS label
         FROM hospitals WHERE hospital_id = ANY($1::uuid[])`,
        ids,
        [ids],
      );
      add("hospital_id", map);
    }
  }

  // ambulances
  if (tableName === "ambulances" && columns.includes("contract_id")) {
    const ids = collectUuidIds(rows, "contract_id");
    const map = await mapByQuery(
      pool,
      `SELECT contract_id::text AS id, COALESCE(agency_name, contract_id::text) AS label
       FROM contracts WHERE contract_id = ANY($1::uuid[])`,
      ids,
      [ids],
    );
    add("contract_id", map);
  }

  // contracts
  if (tableName === "contracts" && columns.includes("main_contact_user_id")) {
    const ids = collectUuidIds(rows, "main_contact_user_id");
    const map = await mapByQuery(
      pool,
      `SELECT user_id::text AS id, COALESCE(NULLIF(TRIM(name), ''), email, user_id::text) AS label
       FROM users WHERE user_id = ANY($1::uuid[])`,
      ids,
      [ids],
    );
    add("main_contact_user_id", map);
  }

  // ambulance_telemetry
  if (tableName === "ambulance_telemetry" && columns.includes("ambulance_id")) {
    const ids = collectUuidIds(rows, "ambulance_id");
    const map = await mapByQuery(
      pool,
      `SELECT ambulance_id::text AS id, COALESCE(vehicle_number, ambulance_id::text) AS label
       FROM ambulances WHERE ambulance_id = ANY($1::uuid[])`,
      ids,
      [ids],
    );
    add("ambulance_id", map);
  }

  // hospital_specialties
  if (tableName === "hospital_specialties" && columns.includes("hospital_id")) {
    const ids = collectUuidIds(rows, "hospital_id");
    const map = await mapByQuery(
      pool,
      `SELECT hospital_id::text AS id, COALESCE(hospital_name, hospital_id::text) AS label
       FROM hospitals WHERE hospital_id = ANY($1::uuid[])`,
      ids,
      [ids],
    );
    add("hospital_id", map);
  }

  return lookups;
}

const ORDER_CANDIDATES = [
  "created_at",
  "recorded_at",
  "update_time",
  "start_time",
  "start_travel_time",
  "telemetry_id",
  "suggestion_id",
] as const;

/** Newest first (youngest rows at top). */
export function pickOrderByColumn(columns: string[]): string | null {
  for (const c of ORDER_CANDIDATES) {
    if (columns.includes(c)) return c;
  }
  return null;
}
