import type { ScheduledEvent } from "aws-lambda";
import { getPool } from "../lib/db";

const ADVISORY_LOCK_KEY = 9042001;
const SNAP_THRESHOLD_MINUTES = 0.75;
const DECAY_FACTOR = 0.05;

// Seed-based baseline wall times; intentionally static for deterministic, low-cost decay.
const BASELINE_BY_HOSPITAL_ID: ReadonlyArray<[string, number]> = [
  ["b0000000-0000-0000-0000-000000000001", 38],
  ["b0000000-0000-0000-0000-000000000002", 50],
  ["b0000000-0000-0000-0000-000000000003", 27],
  ["b0000000-0000-0000-0000-000000000004", 26],
  ["b0000000-0000-0000-0000-000000000005", 59],
  ["b0000000-0000-0000-0000-000000000006", 54],
  ["b0000000-0000-0000-0000-000000000007", 43],
  ["b0000000-0000-0000-0000-000000000008", 41],
  ["b0000000-0000-0000-0000-000000000009", 79],
  ["b0000000-0000-0000-0000-000000000010", 46],
  ["b0000000-0000-0000-0000-000000000011", 55],
  ["b0000000-0000-0000-0000-000000000012", 33],
  ["b0000000-0000-0000-0000-000000000013", 36],
  ["b0000000-0000-0000-0000-000000000014", 25],
  ["b0000000-0000-0000-0000-000000000015", 40],
  ["b0000000-0000-0000-0000-000000000016", 47],
  ["b0000000-0000-0000-0000-000000000017", 31],
  ["b0000000-0000-0000-0000-000000000018", 42],
  ["b0000000-0000-0000-0000-000000000019", 49],
  ["b0000000-0000-0000-0000-000000000020", 56],
  ["b0000000-0000-0000-0000-000000000021", 50],
  ["b0000000-0000-0000-0000-000000000022", 38],
  ["b0000000-0000-0000-0000-000000000023", 31],
  ["b0000000-0000-0000-0000-000000000024", 48],
  ["b0000000-0000-0000-0000-000000000025", 10],
];

function buildBaselineValuesClause(startAt: number): { valuesSql: string; params: Array<string | number> } {
  const params: Array<string | number> = [];
  const tuples: string[] = [];
  let idx = startAt;
  for (const [hospitalId, baseline] of BASELINE_BY_HOSPITAL_ID) {
    tuples.push(`($${idx++}::uuid, $${idx++}::double precision)`);
    params.push(hospitalId, baseline);
  }
  return { valuesSql: tuples.join(", "), params };
}

export async function handler(_event: ScheduledEvent): Promise<void> {
  const pool = getPool();
  const client = await pool.connect();
  let hasLock = false;
  try {
    const { rows: lockRows } = await client.query(
      `SELECT pg_try_advisory_lock($1) AS acquired`,
      [ADVISORY_LOCK_KEY],
    );
    hasLock = Boolean(lockRows[0]?.acquired);
    if (!hasLock) {
      console.log("hospitalWallTimeDecay skipped: another run already holds advisory lock");
      return;
    }

    const { valuesSql, params } = buildBaselineValuesClause(3);
    const sql = `
      WITH baselines(hospital_id, baseline_minutes) AS (
        VALUES ${valuesSql}
      )
      UPDATE hospitals h
      SET er_wall_time_minutes =
        CASE
          WHEN ABS(b.baseline_minutes - h.er_wall_time_minutes) <= $1
            THEN b.baseline_minutes
          ELSE h.er_wall_time_minutes + ($2 * (b.baseline_minutes - h.er_wall_time_minutes))
        END
      FROM baselines b
      WHERE h.hospital_id = b.hospital_id
        AND ABS(b.baseline_minutes - h.er_wall_time_minutes) > 0.000001
      RETURNING h.hospital_id
    `;
    const { rowCount } = await client.query(sql, [SNAP_THRESHOLD_MINUTES, DECAY_FACTOR, ...params]);
    console.log("hospitalWallTimeDecay completed", { updatedHospitals: rowCount ?? 0 });
  } finally {
    if (hasLock) {
      await client.query(`SELECT pg_advisory_unlock($1)`, [ADVISORY_LOCK_KEY]);
    }
    client.release();
  }
}
