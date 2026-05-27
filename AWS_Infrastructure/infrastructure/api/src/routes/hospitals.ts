import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda'
import { Route } from '../index'
import { query } from '../db'
import { ok, created, badRequest, notFound, serverError } from '../response'
import { requireAuth, requireRole, parseBody, getQueryParam } from '../types'

async function listHospitals(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    requireAuth(event)
    const result = await query(
      `SELECT h.hospital_id, h.hospital_name,
              ST_Y(h.location::geometry) AS lat,
              ST_X(h.location::geometry) AS long,
              h.geofence_radius_meters, h.er_wall_time_minutes, h.phone_number,
              (SELECT COUNT(*)::int FROM routes r
               WHERE r.navigating_to_hospital_id = h.hospital_id
                 AND r.end_travel_time IS NULL
                 AND r.dropped_off_patient_time IS NULL) AS en_route_num,
              (SELECT COUNT(*)::int FROM routes r
               WHERE r.navigating_to_hospital_id = h.hospital_id
                 AND r.end_travel_time IS NOT NULL
                 AND r.dropped_off_patient_time IS NULL) AS at_hospital_num
       FROM hospitals h
       ORDER BY h.hospital_name`,
    )
    return ok({ hospitals: result.rows, count: result.rows.length })
  } catch (err) {
    console.error('listHospitals error:', err)
    return serverError()
  }
}

async function getNearbyHospitals(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    requireAuth(event)
    const lat = parseFloat(getQueryParam(event, 'latitude') || '')
    const lng = parseFloat(getQueryParam(event, 'longitude') || '')
    const radiusKm = parseFloat(getQueryParam(event, 'radiusKm') || '50')

    if (isNaN(lat) || isNaN(lng)) {
      return badRequest('latitude and longitude query parameters are required')
    }

    const result = await query(
      `SELECT h.hospital_id, h.hospital_name,
              ST_Y(h.location::geometry) AS lat,
              ST_X(h.location::geometry) AS long,
              h.geofence_radius_meters, h.er_wall_time_minutes, h.phone_number,
              (SELECT COUNT(*)::int FROM routes r
               WHERE r.navigating_to_hospital_id = h.hospital_id
                 AND r.end_travel_time IS NULL
                 AND r.dropped_off_patient_time IS NULL) AS en_route_num,
              (SELECT COUNT(*)::int FROM routes r
               WHERE r.navigating_to_hospital_id = h.hospital_id
                 AND r.end_travel_time IS NOT NULL
                 AND r.dropped_off_patient_time IS NULL) AS at_hospital_num,
              ROUND(ST_Distance(
                h.location::geography,
                ST_SetSRID(ST_Point($1, $2), 4326)::geography
              ) / 1000)::INT AS distance_km
       FROM hospitals h
       WHERE h.location IS NOT NULL
         AND ST_DWithin(
           h.location::geography,
           ST_SetSRID(ST_Point($1, $2), 4326)::geography,
           $3 * 1000
         )
       ORDER BY distance_km ASC
       LIMIT 50`,
      [lng, lat, radiusKm],
    )

    return ok({ hospitals: result.rows, count: result.rows.length, latitude: lat, longitude: lng, radiusKm })
  } catch (err) {
    console.error('getNearbyHospitals error:', err)
    return serverError()
  }
}

async function getHospital(event: APIGatewayProxyEvent, params: Record<string, string>): Promise<APIGatewayProxyResult> {
  try {
    requireAuth(event)
    const result = await query(
      `SELECT h.hospital_id, h.hospital_name,
              ST_Y(h.location::geometry) AS lat,
              ST_X(h.location::geometry) AS long,
              h.geofence_radius_meters, h.er_wall_time_minutes, h.phone_number,
              (SELECT COUNT(*)::int FROM routes r
               WHERE r.navigating_to_hospital_id = h.hospital_id
                 AND r.end_travel_time IS NULL
                 AND r.dropped_off_patient_time IS NULL) AS en_route_num,
              (SELECT COUNT(*)::int FROM routes r
               WHERE r.navigating_to_hospital_id = h.hospital_id
                 AND r.end_travel_time IS NOT NULL
                 AND r.dropped_off_patient_time IS NULL) AS at_hospital_num,
              COALESCE(json_agg(json_build_object(
                'specialty_key', hs.specialty_key,
                'specialty_level', hs.specialty_level,
                'diversion_status', hs.diversion_status
              )) FILTER (WHERE hs.specialty_key IS NOT NULL), '[]') AS specialties
       FROM hospitals h
       LEFT JOIN hospital_specialties hs ON h.hospital_id = hs.hospital_id
       WHERE h.hospital_id = $1
       GROUP BY h.hospital_id`,
      [params.id],
    )
    if (result.rows.length === 0) return notFound('Hospital not found')
    return ok({ hospital: result.rows[0] })
  } catch (err) {
    console.error('getHospital error:', err)
    return serverError()
  }
}

async function createHospital(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, 'admin')
    const body = parseBody<{
      hospital_name: string
      lat: number
      long: number
      er_wall_time_minutes?: number
      phone_number?: string
    }>(event)

    if (!body.hospital_name) return badRequest('hospital_name is required')

    const location = body.lat != null && body.long != null
      ? `ST_SetSRID(ST_Point(${body.long}, ${body.lat}), 4326)`
      : null

    const result = await query(
      `INSERT INTO hospitals (hospital_name, location, er_wall_time_minutes, phone_number)
       VALUES ($1, ${location ? `ST_SetSRID(ST_Point($2, $3), 4326)` : 'NULL'}, $4, $5)
       RETURNING hospital_id, hospital_name, er_wall_time_minutes, phone_number`,
      location
        ? [body.hospital_name, body.long, body.lat, body.er_wall_time_minutes ?? 0, body.phone_number ?? null]
        : [body.hospital_name, body.er_wall_time_minutes ?? 0, body.phone_number ?? null],
    )

    return created({ hospital: result.rows[0] })
  } catch (err) {
    console.error('createHospital error:', err)
    return serverError()
  }
}

async function updateHospital(event: APIGatewayProxyEvent, params: Record<string, string>): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, 'admin', 'hospital')
    const body = parseBody<Record<string, any>>(event)

    const sets: string[] = []
    const values: any[] = []

    if (body.hospital_name !== undefined) {
      values.push(body.hospital_name)
      sets.push(`hospital_name = $${values.length}`)
    }
    if (body.er_wall_time_minutes !== undefined) {
      values.push(body.er_wall_time_minutes)
      sets.push(`er_wall_time_minutes = $${values.length}`)
    }
    if (body.phone_number !== undefined) {
      values.push(body.phone_number)
      sets.push(`phone_number = $${values.length}`)
    }
    if (body.lat != null && body.long != null) {
      values.push(body.long, body.lat)
      sets.push(`location = ST_SetSRID(ST_Point($${values.length - 1}, $${values.length}), 4326)`)
    }
    if (sets.length === 0) return badRequest('No fields to update')

    values.push(params.id)
    const result = await query(
      `UPDATE hospitals SET ${sets.join(', ')} WHERE hospital_id = $${values.length}
       RETURNING hospital_id, hospital_name, er_wall_time_minutes, phone_number`,
      values,
    )
    if (result.rows.length === 0) return notFound('Hospital not found')
    return ok({ hospital: result.rows[0] })
  } catch (err) {
    console.error('updateHospital error:', err)
    return serverError()
  }
}

async function deleteHospital(event: APIGatewayProxyEvent, params: Record<string, string>): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, 'admin')
    const result = await query(
      `DELETE FROM hospitals WHERE hospital_id = $1 RETURNING hospital_id`,
      [params.id],
    )
    if (result.rows.length === 0) return notFound('Hospital not found')
    return ok({ message: 'Hospital deleted' })
  } catch (err) {
    console.error('deleteHospital error:', err)
    return serverError()
  }
}

export const hospitalRoutes: Route[] = [
  { method: 'GET', path: '/hospitals/nearby', handler: getNearbyHospitals },
  { method: 'GET', path: '/hospitals', handler: listHospitals },
  { method: 'GET', path: '/hospitals/:id', handler: getHospital },
  { method: 'POST', path: '/hospitals', handler: createHospital },
  { method: 'PUT', path: '/hospitals/:id', handler: updateHospital },
  { method: 'DELETE', path: '/hospitals/:id', handler: deleteHospital },
]
