import type { Pool } from "pg";

/** Keep in sync with CREATE TABLE names in public-schema/init.sql */
export const REQUIRED_PUBLIC_TABLES = [
  "contracts",
  "users",
  "hospitals",
  "hospital_specialties",
  "ambulances",
  "shifts",
  "routes",
  "route_suggestions",
  "ambulance_telemetry",
] as const;

export type RequiredTable = (typeof REQUIRED_PUBLIC_TABLES)[number];

export interface SchemaCheckResult {
  schemaOk: boolean;
  missingTables: string[];
  presentTables: string[];
}

export async function checkRequiredPublicTables(pool: Pool): Promise<SchemaCheckResult> {
  const { rows } = await pool.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
  );
  const present = new Set(rows.map((r) => r.table_name));
  const missingTables = REQUIRED_PUBLIC_TABLES.filter((t) => !present.has(t));
  const presentTables = REQUIRED_PUBLIC_TABLES.filter((t) => present.has(t));
  return {
    schemaOk: missingTables.length === 0,
    missingTables,
    presentTables,
  };
}
