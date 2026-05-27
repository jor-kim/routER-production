import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda'
import { Route } from '../index'
import { query } from '../db'
import { ok, badRequest, notFound, serverError } from '../response'
import { requireAuth, requireRole, parseBody, getQueryParam } from '../types'

async function getSpecialtiesForHospital(
  event: APIGatewayProxyEvent,
  params: Record<string, string>,
): Promise<APIGatewayProxyResult> {
  try {
    requireAuth(event)
    const result = await query(
      `SELECT specialty_key, specialty_level, diversion_status,
              update_time, num_approved, num_disagree, responders
       FROM hospital_specialties
       WHERE hospital_id = $1
       ORDER BY specialty_key`,
      [params.hospitalId],
    )
    return ok({ specialties: result.rows, hospital_id: params.hospitalId })
  } catch (err) {
    console.error('getSpecialtiesForHospital error:', err)
    return serverError()
  }
}

async function getHospitalsBySpecialty(event: APIGatewayProxyEvent, params: Record<string, string>): Promise<APIGatewayProxyResult> {
  try {
    requireAuth(event)
    const specialty = params.specialty
    const levelFilter = getQueryParam(event, 'level')

    let sql = `
      SELECT h.hospital_id, h.hospital_name,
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
             hs.specialty_level, hs.diversion_status
      FROM hospitals h
      JOIN hospital_specialties hs ON h.hospital_id = hs.hospital_id
      WHERE hs.specialty_key = $1::hospital_specialty_type`

    const values: any[] = [specialty]

    if (levelFilter) {
      values.push(levelFilter)
      sql += ` AND hs.specialty_level = $${values.length}`
    }

    sql += ` ORDER BY h.er_wall_time_minutes ASC`

    const result = await query(sql, values)
    return ok({ hospitals: result.rows, specialty, count: result.rows.length })
  } catch (err) {
    console.error('getHospitalsBySpecialty error:', err)
    return serverError()
  }
}

async function upsertSpecialty(
  event: APIGatewayProxyEvent,
  params: Record<string, string>,
): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, 'admin', 'hospital')
    const body = parseBody<{
      specialty_level?: string
      diversion_status?: string
    }>(event)

    const result = await query(
      `INSERT INTO hospital_specialties (hospital_id, specialty_key, specialty_level, diversion_status, update_time)
       VALUES ($1, $2::hospital_specialty_type, $3, COALESCE($4::diversion_status, 'open'), now())
       ON CONFLICT (hospital_id, specialty_key)
       DO UPDATE SET
         specialty_level = COALESCE($3, hospital_specialties.specialty_level),
         diversion_status = COALESCE($4::diversion_status, hospital_specialties.diversion_status),
         update_time = now()
       RETURNING *`,
      [params.hospitalId, params.specialtyKey, body.specialty_level ?? null, body.diversion_status ?? null],
    )

    return ok({ specialty: result.rows[0] })
  } catch (err) {
    console.error('upsertSpecialty error:', err)
    return serverError()
  }
}

async function voteOnDiversion(
  event: APIGatewayProxyEvent,
  params: Record<string, string>,
): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireAuth(event)
    const { vote } = parseBody<{ vote: 'agree' | 'disagree' }>(event)

    if (!vote || !['agree', 'disagree'].includes(vote)) {
      return badRequest('vote must be "agree" or "disagree"')
    }

    const existing = await query(
      `SELECT responders FROM hospital_specialties
       WHERE hospital_id = $1 AND specialty_key = $2::hospital_specialty_type`,
      [params.hospitalId, params.specialtyKey],
    )

    if (existing.rows.length === 0) return notFound('Specialty not found for this hospital')

    const responders: string[] = existing.rows[0].responders || []
    if (responders.includes(auth.sub)) {
      return badRequest('You have already voted')
    }

    const field = vote === 'agree' ? 'num_approved' : 'num_disagree'
    const result = await query(
      `UPDATE hospital_specialties
       SET ${field} = ${field} + 1,
           responders = array_append(responders, $1::uuid),
           update_time = now()
       WHERE hospital_id = $2 AND specialty_key = $3::hospital_specialty_type
       RETURNING *`,
      [auth.sub, params.hospitalId, params.specialtyKey],
    )

    return ok({ specialty: result.rows[0] })
  } catch (err) {
    console.error('voteOnDiversion error:', err)
    return serverError()
  }
}

export const hospitalSpecialtyRoutes: Route[] = [
  { method: 'GET', path: '/hospitals/specialty/:specialty', handler: getHospitalsBySpecialty },
  { method: 'GET', path: '/hospitals/:hospitalId/specialties', handler: getSpecialtiesForHospital },
  { method: 'GET', path: '/hospital-specialties/:hospitalId', handler: getSpecialtiesForHospital },
  { method: 'PUT', path: '/hospital-specialties/:hospitalId/:specialtyKey', handler: upsertSpecialty },
  { method: 'POST', path: '/hospital-specialties/:hospitalId/:specialtyKey/vote', handler: voteOnDiversion },
]
