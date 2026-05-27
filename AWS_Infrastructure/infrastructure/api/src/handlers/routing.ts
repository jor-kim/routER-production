import type { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { LocationClient, CalculateRouteMatrixCommand } from "@aws-sdk/client-location";
import { getPool } from "../lib/db";
import { getCaller, getAppUserForCaller, requireRole } from "../lib/auth";
import { ok, created, badRequest, notFound, forbidden, serverError, corsOptions, withCorsForOrigin } from "../lib/response";

const location = new LocationClient({});
const ROUTE_CALCULATOR_NAME = process.env.ROUTE_CALCULATOR_NAME;

const HEURISTIC_SPECIALTIES = ["trauma", "stemi", "stroke"];
const KM_TO_MILES = 0.621371;
const HEURISTIC_MIN_PER_MILE = 1.55;

export async function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    const method = event.httpMethod;
    const resource = event.resource;
    const origin = event.headers?.origin ?? event.headers?.Origin;

    if (method === "OPTIONS") return withCorsForOrigin(corsOptions(), origin);
    if (method === "POST" && resource === "/routes") return withCorsForOrigin(await createRoute(event), origin);
    if (method === "GET" && resource === "/routes/{id}") return withCorsForOrigin(await getRoute(event), origin);
    if (method === "PUT" && resource === "/routes/{id}") return withCorsForOrigin(await updateRoute(event), origin);
    if (method === "DELETE" && resource === "/routes/{id}") return withCorsForOrigin(await deleteRoute(event), origin);
    if (method === "GET" && resource === "/routes/{id}/suggestions") return withCorsForOrigin(await getSuggestions(event), origin);
    if (method === "GET" && resource === "/routes/suggestions/latest") return withCorsForOrigin(await getLatestSuggestions(event), origin);

    return withCorsForOrigin(notFound("Route not found"), origin);
  } catch (err) {
    console.error("RoutingFunction error", err);
    const origin = event.headers?.origin ?? event.headers?.Origin;
    return withCorsForOrigin(serverError(), origin);
  }
}

/** Max seconds after arrival for drop-off offset (48 hours). */
const MAX_DROPOFF_OFFSET_SECONDS = 48 * 60 * 60;

type RouteRow = {
  route_id: string;
  shift_id: string;
  user_id: string;
  shift_end: Date | null;
  navigating_to_hospital_id: string | null;
  end_travel_time: Date | null;
  dropped_off_patient_time: Date | null;
};

async function loadRouteForUser(routeId: string, userId: string): Promise<RouteRow | null> {
  const { rows } = await getPool().query(
    `SELECT r.route_id, r.shift_id, r.navigating_to_hospital_id, r.end_travel_time, r.dropped_off_patient_time,
            s.user_id, s.end_time AS shift_end
     FROM routes r
     JOIN shifts s ON s.shift_id = r.shift_id
     WHERE r.route_id = $1`,
    [routeId],
  );
  if (rows.length === 0) return null;
  const r = rows[0];
  if (r.user_id !== userId) return null;
  return r as RouteRow;
}

// ── POST /routes ────────────────────────────────────────────
// Body: { shiftId, hospitalSpecialty?, hospitalIds?, queryMode?, lat, lng, ambulanceId? }

async function createRoute(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const caller = getCaller(event);
  if (!caller) return forbidden();
  const user = await getAppUserForCaller(caller);
  if (!user) return forbidden();
  if (!requireRole(user, "driver")) return forbidden("Only drivers can create routes");

  const body = JSON.parse(event.body ?? "{}");
  const { shiftId, hospitalSpecialty, hospitalIds, queryMode, lat, lng, ambulanceId } = body;
  if (!shiftId) return badRequest("shiftId is required");
  if (lat == null || lng == null) return badRequest("lat and lng are required");
  const requestedHospitalIds = Array.isArray(hospitalIds)
    ? hospitalIds.filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    : [];

  const pool = getPool();
  const { rows: shiftRows } = await pool.query(
    `SELECT shift_id, user_id, end_time, ambulance_id FROM shifts WHERE shift_id = $1`,
    [shiftId],
  );
  if (shiftRows.length === 0) return notFound("Shift not found");
  const shift = shiftRows[0];
  if (shift.user_id !== user.userId) return forbidden("Shift does not belong to you");
  if (shift.end_time != null) return badRequest("Cannot create a route on an ended shift");

  const effectiveAmbulanceId = ambulanceId ?? shift.ambulance_id;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const { rows: routeRows } = await client.query(
      `INSERT INTO routes (shift_id, ambulance_id, hospital_specialty, start_location, start_travel_time)
       VALUES ($1, $2, $3, ST_MakePoint($5, $4)::geography, now())
       RETURNING route_id, shift_id, hospital_specialty, start_travel_time, created_at`,
      [shiftId, effectiveAmbulanceId ?? null, hospitalSpecialty ?? null, lat, lng],
    );
    const route = routeRows[0];

    const filters = ["h.location IS NOT NULL"];
    const queryParams: unknown[] = [lat, lng];
    let nextParam = 3;

    if (hospitalSpecialty) {
      filters.push(`EXISTS (
        SELECT 1 FROM hospital_specialties hs
        WHERE hs.hospital_id = h.hospital_id
          AND hs.specialty_key = $${nextParam}
          AND hs.diversion_status != 'closed'
      )`);
      queryParams.push(hospitalSpecialty);
      nextParam += 1;
    }

    if (requestedHospitalIds.length > 0) {
      filters.push(`h.hospital_id = ANY($${nextParam}::uuid[])`);
      queryParams.push(requestedHospitalIds);
      nextParam += 1;
    }

    // Step 1: Fetch candidate hospitals by straight-line distance (Haversine)
    const candidatesQuery = `
      SELECT
        h.hospital_id,
        h.hospital_name,
        h.er_wall_time_minutes,
        ST_Y(h.location::geometry) AS lat,
        ST_X(h.location::geometry) AS lng
      FROM hospitals h
      WHERE ${filters.join(" AND ")}
      ORDER BY ST_Distance(h.location, ST_MakePoint($2, $1)::geography) ASC
      LIMIT 20`;

    const { rows: candidates } = await client.query(candidatesQuery, queryParams);

    let suggestions: any[] = [];
    if (candidates.length > 0 && ROUTE_CALCULATOR_NAME) {
      // Step 2: Call AWS Route Matrix for those candidates
      const command = new CalculateRouteMatrixCommand({
        CalculatorName: ROUTE_CALCULATOR_NAME,
        DeparturePositions: [[lng, lat]],
        DestinationPositions: candidates.map((c) => [Number(c.lng), Number(c.lat)]),
        TravelMode: "Car",
        DepartNow: true,
      });

      const rootRes = await location.send(command).catch(err => {
        console.error("AWS Route Matrix call failed", err);
        return null;
      });
      
      const matrix = rootRes?.RouteMatrix ?? [];

      // Step 3: Combine with offload times and apply specialized heuristics
      const isHeuristic = hospitalSpecialty && HEURISTIC_SPECIALTIES.includes(hospitalSpecialty.toLowerCase());
      
      const rankedResults = candidates.map((c, idx) => {
        const awsMatch = (matrix[0] && matrix[0][idx]) ? matrix[0][idx] : null;
        let travelMinutes = 0;
        const roundedWallTime = Math.max(0, Math.round(Number(c.er_wall_time_minutes ?? 0)));
        
        // awsMatch.Distance is in kilometers
        if (awsMatch && awsMatch.Distance != null && awsMatch.DurationSeconds != null) {
          const trafficMinutes = Math.round(awsMatch.DurationSeconds / 60);
          
          if (isHeuristic) {
            // Formula: MIN(road_miles * 1.55, traffic_aware_duration)
            const roadMiles = awsMatch.Distance * KM_TO_MILES;
            const heuristicMinutes = Math.round(roadMiles * HEURISTIC_MIN_PER_MILE);
            travelMinutes = Math.min(heuristicMinutes, trafficMinutes);
          } else {
            // Live traffic-aware duration
            travelMinutes = trafficMinutes;
          }
        } else {
          // Fallback if matrix fails for a specific destination
          travelMinutes = 999; 
        }

        return {
          hospitalId: c.hospital_id,
          travelMinutes,
          wallTime: roundedWallTime,
          totalScore: travelMinutes + roundedWallTime,
        };
      });

      // Step 4: Ranking strategy
      // - nearest mode with no specialty filter and no explicit hospital id list: travel-time first
      // - all other flows: total score
      const nearestModeOnly =
        queryMode === "nearest" && !hospitalSpecialty && requestedHospitalIds.length === 0;
      if (nearestModeOnly) {
        rankedResults.sort((a, b) => {
          if (a.travelMinutes !== b.travelMinutes) return a.travelMinutes - b.travelMinutes;
          return a.totalScore - b.totalScore;
        });
      } else {
        rankedResults.sort((a, b) => a.totalScore - b.totalScore);
      }
      const topSuggestions = requestedHospitalIds.length > 0 ? rankedResults : rankedResults.slice(0, 10);

      // Step 5: Insert into route_suggestions
      const insertVals: string[] = [];
      const insertParams: any[] = [route.route_id];
      let pI = 2;

      for (let i = 0; i < topSuggestions.length; i++) {
        const s = topSuggestions[i];
        insertVals.push(`($1, $${pI}, $${pI + 1}, $${pI + 2}, $${pI + 3}, $${pI + 4})`);
        insertParams.push(s.hospitalId, i + 1, s.travelMinutes, s.wallTime, s.totalScore);
        pI += 5;
      }

      if (insertVals.length > 0) {
        const { rows: sugRows } = await client.query(`
          INSERT INTO route_suggestions
            (route_id, hospital_id, suggestion_rank, estimated_travel_minutes, hospital_wall_time_minutes, total_score)
          VALUES ${insertVals.join(", ")}
          RETURNING suggestion_id, hospital_id, suggestion_rank, estimated_travel_minutes,
                    hospital_wall_time_minutes, total_score`,
          insertParams
        );
        suggestions = sugRows;
      }
    }

    await client.query("COMMIT");
    return created({ ...route, suggestions });
  } catch (e) {
    if (client) await client.query("ROLLBACK");
    console.error("createRoute failed", e);
    throw e;
  } finally {
    if (client) client.release();
  }
}

// ── GET /routes/:id ─────────────────────────────────────────

async function getRoute(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const caller = getCaller(event);
  if (!caller) return forbidden();
  const user = await getAppUserForCaller(caller);
  if (!user) return forbidden();

  const id = event.pathParameters?.id;
  const row = await loadRouteForUser(id!, user.userId);
  if (!row) return notFound("Route not found");

  const { rows } = await getPool().query(
    `SELECT route_id, shift_id, ambulance_id, hospital_specialty,
            navigation_history, navigating_to_hospital_id, arrival_hospital_id,
            start_travel_time, end_travel_time, dropped_off_patient_time,
            decision_time_seconds, created_at,
            ST_Y(start_location::geometry) AS start_lat,
            ST_X(start_location::geometry) AS start_lng
     FROM routes WHERE route_id = $1`,
    [id],
  );
  return ok(rows[0]);
}

// ── PUT /routes/:id ─────────────────────────────────────────
// Body: { navigatingToHospitalId?, arrivalHospitalId?, endTravelTime?, droppedOffPatientTime?,
//         dropoffOffsetSeconds?, decisionTimeSeconds?, navigationHistory? }
// Arrival: endTravelTime may be sent for backward compatibility; server sets end_travel_time to DB now().
// Drop-off: prefer dropoffOffsetSeconds (seconds after stored end_travel_time); legacy droppedOffPatientTime still accepted.

async function updateRoute(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const caller = getCaller(event);
  if (!caller) return forbidden();
  const user = await getAppUserForCaller(caller);
  if (!user) return forbidden();
  if (!requireRole(user, "driver")) return forbidden("Only drivers can update routes");

  const id = event.pathParameters?.id;
  if (!id) return badRequest("Route id is required");
  const body = JSON.parse(event.body ?? "{}");
  const navigatingToHospitalId: string | undefined = body.navigatingToHospitalId;
  const endTravelTime: string | undefined = body.endTravelTime;
  const droppedOffPatientTime: string | undefined = body.droppedOffPatientTime;
  const dropoffOffsetSecondsRaw: unknown = body.dropoffOffsetSeconds;
  const arrivalHospitalId: string | undefined = body.arrivalHospitalId;

  const hasArrival = endTravelTime !== undefined;
  const hasDropIso = droppedOffPatientTime !== undefined;
  const hasDropOffset = dropoffOffsetSecondsRaw !== undefined;

  if (hasDropIso && hasDropOffset) {
    return badRequest("Send only one of droppedOffPatientTime or dropoffOffsetSeconds");
  }
  if (hasArrival && hasDropOffset) {
    return badRequest("Record arrival and drop-off in separate requests");
  }
  if (hasArrival && hasDropIso) {
    return badRequest("Record arrival and drop-off in separate requests");
  }

  let dropoffOffsetSeconds: number | undefined;
  if (hasDropOffset) {
    if (typeof dropoffOffsetSecondsRaw !== "number" || !Number.isInteger(dropoffOffsetSecondsRaw)) {
      return badRequest("dropoffOffsetSeconds must be an integer");
    }
    if (dropoffOffsetSecondsRaw < 0) {
      return badRequest("dropoffOffsetSeconds must be non-negative");
    }
    if (dropoffOffsetSecondsRaw > MAX_DROPOFF_OFFSET_SECONDS) {
      return badRequest(`dropoffOffsetSeconds must be at most ${MAX_DROPOFF_OFFSET_SECONDS}`);
    }
    dropoffOffsetSeconds = dropoffOffsetSecondsRaw;
  }

  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const { rows: routeRows } = await client.query(
      `SELECT r.route_id, r.shift_id, r.navigating_to_hospital_id, r.end_travel_time, r.dropped_off_patient_time,
              r.arrival_hospital_id, s.user_id, s.end_time AS shift_end
       FROM routes r
       JOIN shifts s ON s.shift_id = r.shift_id
       WHERE r.route_id = $1
       FOR UPDATE`,
      [id],
    );
    if (routeRows.length === 0) {
      await client.query("ROLLBACK");
      return notFound("Route not found");
    }

    const row = routeRows[0] as RouteRow & { arrival_hospital_id: string | null };
    if (row.user_id !== user.userId) {
      await client.query("ROLLBACK");
      return notFound("Route not found");
    }
    if (row.shift_end != null) {
      await client.query("ROLLBACK");
      return badRequest("Cannot update routes on an ended shift");
    }

    if ((hasDropIso || hasDropOffset) && row.dropped_off_patient_time != null) {
      await client.query("COMMIT");
      return ok({ updated: true, duplicate: true });
    }

    if (hasArrival && row.end_travel_time != null) {
      await client.query("COMMIT");
      return ok({ updated: true, duplicate: true });
    }

    let nextNav = row.navigating_to_hospital_id;
    let nextEndTravel: Date | string | null = row.end_travel_time;
    let nextDropped: Date | string | null = row.dropped_off_patient_time;
    let nextArrivalId = row.arrival_hospital_id;
    let useServerNowForArrival = false;
    let useDropoffOffsetSql = false;

    if (navigatingToHospitalId !== undefined) {
      if (row.navigating_to_hospital_id != null) {
        await client.query("ROLLBACK");
        return badRequest("Destination is already set for this route");
      }
      const { rows: hosp } = await client.query(
        `SELECT 1 FROM hospitals WHERE hospital_id = $1 LIMIT 1`,
        [navigatingToHospitalId],
      );
      if (hosp.length === 0) {
        await client.query("ROLLBACK");
        return badRequest("Hospital not found");
      }
      const { rows: conflict } = await client.query(
        `SELECT 1 FROM routes
         WHERE shift_id = $1 AND route_id <> $2
           AND navigating_to_hospital_id IS NOT NULL
           AND dropped_off_patient_time IS NULL
         LIMIT 1`,
        [row.shift_id, id],
      );
      if (conflict.length > 0) {
        await client.query("ROLLBACK");
        return badRequest("Another active route already has a destination for this shift");
      }
      nextNav = navigatingToHospitalId;
    }

    if (hasArrival) {
      const navForArrival = nextNav ?? row.navigating_to_hospital_id;
      if (!navForArrival) {
        await client.query("ROLLBACK");
        return badRequest("Set navigatingToHospitalId before recording arrival");
      }
      useServerNowForArrival = true;
      nextEndTravel = row.end_travel_time;
      nextArrivalId = arrivalHospitalId ?? navForArrival;
    }

    if (hasDropIso) {
      const effectiveEnd = nextEndTravel ?? row.end_travel_time;
      if (!effectiveEnd) {
        await client.query("ROLLBACK");
        return badRequest("Record arrival (endTravelTime) before patient drop-off");
      }
      if (!nextArrivalId) {
        await client.query("ROLLBACK");
        return badRequest("Route arrivalHospitalId is required before patient drop-off");
      }
      nextDropped = droppedOffPatientTime;
    }

    if (dropoffOffsetSeconds !== undefined) {
      const effectiveEnd = row.end_travel_time;
      if (!effectiveEnd) {
        await client.query("ROLLBACK");
        return badRequest("Record arrival before patient drop-off");
      }
      const arrivalIdForDrop = row.arrival_hospital_id;
      if (!arrivalIdForDrop) {
        await client.query("ROLLBACK");
        return badRequest("Route arrival hospital is required before patient drop-off");
      }
      nextArrivalId = arrivalIdForDrop;
      useDropoffOffsetSql = true;
      nextDropped = null;
    }

    const sets: string[] = [];
    const params: unknown[] = [];
    let idx = 1;

    if (navigatingToHospitalId !== undefined) {
      sets.push(`navigating_to_hospital_id = $${idx++}`);
      params.push(nextNav);
    }
    if (useServerNowForArrival) {
      sets.push(`end_travel_time = now()`);
      sets.push(`arrival_hospital_id = $${idx++}`);
      params.push(nextArrivalId);
    }
    if (hasDropIso) {
      sets.push(`dropped_off_patient_time = $${idx++}`);
      params.push(nextDropped);
    }
    if (useDropoffOffsetSql) {
      sets.push(`dropped_off_patient_time = end_travel_time + ($${idx++} * INTERVAL '1 second')`);
      params.push(dropoffOffsetSeconds);
    }

    if (body.decisionTimeSeconds !== undefined) {
      sets.push(`decision_time_seconds = $${idx++}`);
      params.push(body.decisionTimeSeconds);
    }

    if (body.navigationHistory !== undefined) {
      sets.push(`navigation_history = $${idx++}`);
      params.push(JSON.stringify(body.navigationHistory));
    }

    if (sets.length === 0) {
      await client.query("ROLLBACK");
      return badRequest("No fields to update");
    }

    params.push(id);
    const { rowCount } = await client.query(
      `UPDATE routes SET ${sets.join(", ")} WHERE route_id = $${idx}`,
      params,
    );
    if (rowCount === 0) {
      await client.query("ROLLBACK");
      return notFound("Route not found");
    }

    if (hasDropIso && nextArrivalId && nextEndTravel && nextDropped) {
      const endMs = new Date(nextEndTravel).getTime();
      const droppedMs = new Date(nextDropped).getTime();
      if (!Number.isFinite(endMs) || !Number.isFinite(droppedMs)) {
        await client.query("ROLLBACK");
        return badRequest("Invalid droppedOffPatientTime format");
      }
      const offloadMinutes = Math.max(0, (droppedMs - endMs) / 60000);
      await client.query(
        `UPDATE hospitals
         SET er_wall_time_minutes = $1
         WHERE hospital_id = $2`,
        [offloadMinutes, nextArrivalId],
      );
    }

    if (useDropoffOffsetSql && nextArrivalId && dropoffOffsetSeconds !== undefined) {
      const offloadMinutes = Math.max(0, dropoffOffsetSeconds / 60);
      await client.query(
        `UPDATE hospitals
         SET er_wall_time_minutes = $1
         WHERE hospital_id = $2`,
        [offloadMinutes, nextArrivalId],
      );
    }

    await client.query("COMMIT");
    return ok({ updated: true });
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

// ── DELETE /routes/:id ──────────────────────────────────────
// Deletes the route row; route_suggestions.route_id is set NULL (never delete suggestions).

async function deleteRoute(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const caller = getCaller(event);
  if (!caller) return forbidden();
  const user = await getAppUserForCaller(caller);
  if (!user) return forbidden();
  if (!requireRole(user, "driver")) return forbidden("Only drivers can delete routes");

  const id = event.pathParameters?.id;
  const row = await loadRouteForUser(id!, user.userId);
  if (!row) return notFound("Route not found");
  if (row.shift_end != null) return badRequest("Cannot delete routes on an ended shift");

  const { rowCount } = await getPool().query(`DELETE FROM routes WHERE route_id = $1`, [id]);
  if (rowCount === 0) return notFound("Route not found");
  return ok({ deleted: true });
}

// ── GET /routes/:id/suggestions ─────────────────────────────

async function getSuggestions(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const caller = getCaller(event);
  if (!caller) return forbidden();
  const user = await getAppUserForCaller(caller);
  if (!user) return forbidden();

  const id = event.pathParameters?.id;
  const row = await loadRouteForUser(id!, user.userId);
  if (!row) return notFound("Route not found");

  const { rows } = await getPool().query(
    `SELECT rs.suggestion_id, rs.hospital_id, h.hospital_name,
            rs.suggestion_rank, rs.estimated_travel_minutes,
            rs.hospital_wall_time_minutes, rs.total_score
     FROM route_suggestions rs
     JOIN hospitals h ON h.hospital_id = rs.hospital_id
     WHERE rs.route_id = $1
     ORDER BY rs.suggestion_rank`,
    [id],
  );
  return ok(rows);
}

// ── GET /routes/suggestions/latest ──────────────────────────
// Most recent route for this user (by routes.created_at), with the same suggestion rows as GET /routes/:id/suggestions.

async function getLatestSuggestions(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const caller = getCaller(event);
  if (!caller) return forbidden();
  const user = await getAppUserForCaller(caller);
  if (!user) return forbidden();

  const pool = getPool();
  const { rows: latestRows } = await pool.query(
    `SELECT r.route_id
     FROM routes r
     JOIN shifts s ON s.shift_id = r.shift_id
     WHERE s.user_id = $1
     ORDER BY r.created_at DESC
     LIMIT 1`,
    [user.userId],
  );

  if (latestRows.length === 0) {
    return ok({ route_id: null, suggestions: [], count: 0 });
  }

  const routeId = latestRows[0].route_id as string;
  const { rows } = await pool.query(
    `SELECT rs.suggestion_id, rs.hospital_id, h.hospital_name,
            rs.suggestion_rank, rs.estimated_travel_minutes,
            rs.hospital_wall_time_minutes, rs.total_score
     FROM route_suggestions rs
     JOIN hospitals h ON h.hospital_id = rs.hospital_id
     WHERE rs.route_id = $1
     ORDER BY rs.suggestion_rank`,
    [routeId],
  );
  return ok({ route_id: routeId, suggestions: rows, count: rows.length });
}
