import type { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { getPool } from "../lib/db";
import { getCaller, getAppUserForCaller } from "../lib/auth";
import { ok, badRequest, notFound, forbidden, serverError, corsOptions, withCorsForOrigin } from "../lib/response";
import type { DiversionStatus, SpecialtyKey } from "../lib/types";
import { VALID_SPECIALTY_LEVELS } from "../lib/types";

/** Subquery: ambulances en route to this hospital (from `routes` only). */
const SQL_EN_ROUTE_COUNT = `(SELECT COUNT(*)::int FROM routes r
   WHERE r.navigating_to_hospital_id = h.hospital_id
     AND r.end_travel_time IS NULL
     AND r.dropped_off_patient_time IS NULL)`;

/** Subquery: ambulances at hospital (arrived, patient not yet dropped off). */
const SQL_AT_HOSPITAL_COUNT = `(SELECT COUNT(*)::int FROM routes r
   WHERE r.navigating_to_hospital_id = h.hospital_id
     AND r.end_travel_time IS NOT NULL
     AND r.dropped_off_patient_time IS NULL)`;

export async function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    const method = event.httpMethod;
    const resource = event.resource;
    const origin = event.headers?.origin ?? event.headers?.Origin;
    
    console.log(`HospitalsFunction: ${method} ${resource}`, { 
      headers: event.headers,
      origin: event.headers?.origin || event.headers?.Origin 
    });

    if (method === "OPTIONS") {
      console.log("Returning OPTIONS response with CORS headers");
      return withCorsForOrigin(corsOptions(), origin);
    }
    if (method === "GET" && resource === "/hospitals") return withCorsForOrigin(await listHospitals(), origin);
    if (method === "GET" && resource === "/hospitals/nearby") return withCorsForOrigin(await nearbyHospitals(event), origin);
    if (method === "GET" && resource === "/hospitals/{id}") return withCorsForOrigin(await getHospital(event), origin);
    if (method === "GET" && resource === "/hospitals/{id}/specialties") return withCorsForOrigin(await getSpecialties(event), origin);
    if (method === "PUT" && resource === "/hospitals/{id}/specialties/{key}") return withCorsForOrigin(await updateSpecialty(event), origin);
    if (method === "GET" && resource === "/hospitals/{id}/load") return withCorsForOrigin(await getLoad(event), origin);

    return withCorsForOrigin(notFound("Route not found"), origin);
  } catch (err) {
    console.error("HospitalsFunction error", err);
    const origin = event.headers?.origin ?? event.headers?.Origin;
    return withCorsForOrigin(serverError(), origin);
  }
}

// ── GET /hospitals ──────────────────────────────────────────

async function listHospitals(): Promise<APIGatewayProxyResult> {
  try {
    const { rows } = await getPool().query(
      `SELECT h.hospital_id, h.hospital_name, h.address, h.phone_number,
              h.geofence_radius_meters, ROUND(h.er_wall_time_minutes)::int AS er_wall_time_minutes,
              ${SQL_EN_ROUTE_COUNT} AS en_route_num,
              ${SQL_AT_HOSPITAL_COUNT} AS at_hospital_num,
              ST_Y(h.location::geometry) AS lat,
              ST_X(h.location::geometry) AS lng,
              COALESCE(
                json_agg(
                  json_build_object(
                    'specialty_key', hs.specialty_key,
                    'specialty_level', hs.specialty_level,
                    'diversion_status', hs.diversion_status
                  )
                  ORDER BY hs.specialty_key
                ) FILTER (WHERE hs.specialty_key IS NOT NULL),
                '[]'
              ) AS specialties
       FROM hospitals h
       LEFT JOIN hospital_specialties hs ON h.hospital_id = hs.hospital_id
       GROUP BY h.hospital_id
       ORDER BY h.hospital_name`,
    );
    return ok(rows);
  } catch (err) {
    // Backward-compatible fallback for environments where newer columns are not yet present.
    console.warn("listHospitals primary query failed; using compatibility fallback", err);
    const { rows } = await getPool().query(
      `SELECT h.hospital_id, h.hospital_name, h.address, h.phone_number,
              ROUND(h.er_wall_time_minutes)::int AS er_wall_time_minutes,
              ${SQL_EN_ROUTE_COUNT} AS en_route_num,
              ${SQL_AT_HOSPITAL_COUNT} AS at_hospital_num,
              ST_Y(h.location::geometry) AS lat,
              ST_X(h.location::geometry) AS lng
       FROM hospitals h
       ORDER BY h.hospital_name`,
    );
    return ok(rows);
  }
}

// ── GET /hospitals/nearby?lat=33.75&lng=-84.39&radius=20 ───

async function nearbyHospitals(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const qs = event.queryStringParameters ?? {};
  const lat = parseFloat(qs.lat ?? "");
  const lng = parseFloat(qs.lng ?? "");
  if (isNaN(lat) || isNaN(lng)) return badRequest("lat and lng query params required");

  const radiusKm = parseFloat(qs.radius ?? "30");

  const { rows } = await getPool().query(
    `SELECT h.hospital_id, h.hospital_name, h.address, h.phone_number,
            h.geofence_radius_meters, ROUND(h.er_wall_time_minutes)::int AS er_wall_time_minutes,
            ${SQL_EN_ROUTE_COUNT} AS en_route_num,
            ${SQL_AT_HOSPITAL_COUNT} AS at_hospital_num,
            ST_Y(h.location::geometry) AS lat,
            ST_X(h.location::geometry) AS lng,
            ROUND((ST_Distance(h.location, ST_MakePoint($2, $1)::geography) / 1000.0)::numeric, 2) AS distance_km
     FROM hospitals h
     WHERE ST_DWithin(h.location, ST_MakePoint($2, $1)::geography, $3 * 1000)
     ORDER BY ST_Distance(h.location, ST_MakePoint($2, $1)::geography)`,
    [lat, lng, radiusKm],
  );
  return ok(rows);
}

// ── GET /hospitals/:id ──────────────────────────────────────

async function getHospital(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const id = event.pathParameters?.id;
  const { rows } = await getPool().query(
    `SELECT h.hospital_id, h.hospital_name, h.address, h.phone_number,
            h.geofence_radius_meters, ROUND(h.er_wall_time_minutes)::int AS er_wall_time_minutes,
            ${SQL_EN_ROUTE_COUNT} AS en_route_num,
            ${SQL_AT_HOSPITAL_COUNT} AS at_hospital_num,
            ST_Y(h.location::geometry) AS lat,
            ST_X(h.location::geometry) AS lng
     FROM hospitals h WHERE h.hospital_id = $1`,
    [id],
  );
  if (rows.length === 0) return notFound("Hospital not found");
  return ok(rows[0]);
}

// ── GET /hospitals/:id/specialties ──────────────────────────

async function getSpecialties(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    const id = event.pathParameters?.id;
    if (!id) {
      console.error("getSpecialties: Missing hospital ID in path parameters");
      return badRequest("Hospital ID is required");
    }
    console.log(`getSpecialties: Querying specialties for hospital ${id}`);
    const { rows } = await getPool().query(
      `SELECT specialty_key, specialty_level, diversion_status,
              update_time, num_approved, num_disagree
       FROM hospital_specialties WHERE hospital_id = $1
       ORDER BY specialty_key`,
      [id],
    );
    console.log(`getSpecialties: Found ${rows.length} specialties for hospital ${id}`);
    return ok(rows);
  } catch (err) {
    console.error(`getSpecialties: Error querying specialties:`, err);
    return serverError("Failed to fetch specialties");
  }
}

// ── PUT /hospitals/:id/specialties/:key ─────────────────────

async function updateSpecialty(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const caller = getCaller(event);
  if (!caller) return forbidden();
  const user = await getAppUserForCaller(caller);
  if (!user) return forbidden();

  const hospitalId = event.pathParameters?.id;
  const specialtyKey = event.pathParameters?.key as SpecialtyKey;

  if (user.userType === "hospital" && user.hospitalId !== hospitalId) {
    return forbidden("You can only update your own hospital");
  }
  if (user.userType === "driver") {
    return forbidden("Drivers cannot update specialties");
  }

  const body = JSON.parse(event.body ?? "{}");
  const diversionStatus: DiversionStatus | undefined = body.diversionStatus;
  const specialtyLevel: string | undefined = body.specialtyLevel;

  if (specialtyLevel) {
    const valid = VALID_SPECIALTY_LEVELS[specialtyKey];
    if (valid && !valid.includes(specialtyLevel)) {
      return badRequest(`Invalid level for ${specialtyKey}: ${specialtyLevel}`);
    }
  }

  const { rowCount } = await getPool().query(
    `UPDATE hospital_specialties
     SET diversion_status = COALESCE($3, diversion_status),
         specialty_level  = COALESCE($4, specialty_level),
         update_time      = now()
     WHERE hospital_id = $1 AND specialty_key = $2`,
    [hospitalId, specialtyKey, diversionStatus ?? null, specialtyLevel ?? null],
  );

  if (rowCount === 0) return notFound("Specialty not found for this hospital");
  return ok({ updated: true });
}

// ── GET /hospitals/:id/load ─────────────────────────────────
// Rows derived from active routes (en route or at hospital) for this facility.

async function getLoad(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const id = event.pathParameters?.id;
  const { rows } = await getPool().query(
    `SELECT r.route_id,
            s.user_id,
            u.name,
            CASE
              WHEN r.end_travel_time IS NULL THEN 'En route'
              ELSE 'At hospital'
            END AS movement_status,
            r.end_travel_time AS arrival_time
     FROM routes r
     JOIN shifts s ON s.shift_id = r.shift_id
     JOIN users u ON u.user_id = s.user_id
     WHERE r.navigating_to_hospital_id = $1
       AND r.dropped_off_patient_time IS NULL
     ORDER BY r.start_travel_time`,
    [id],
  );
  return ok(rows);
}
