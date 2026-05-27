-- temp.sql — scratch hospital "dawson apartment" at 955 Spring St NW, Atlanta, GA
-- Run with the SSM tunnel active, e.g. .\scripts\psql-via-tunnel.ps1 -File public-schema\temp.sql
--
-- ═══════════════════════════════════════════════════════════════════════════════
-- PART 1 — CREATE  (copy from the line below through its COMMIT; or run Part 1 only)
-- ═══════════════════════════════════════════════════════════════════════════════

BEGIN;

-- Fixed id so Part 2 can target the same row without guessing.
-- 955 Spring St NW, Atlanta GA — lat 33.780872392883104, lng -84.38855821720195
INSERT INTO hospitals (
  hospital_id,
  hospital_name,
  location,
  address,
  geofence_radius_meters,
  er_wall_time_minutes
)
VALUES (
  'a0000000-0000-0000-0000-00000000d001'::uuid,
  'dawson apartment',
  ST_SetSRID(ST_MakePoint(-84.38855821720195, 33.780872392883104), 4326)::geography,
  '955 Spring St NW, Atlanta, GA',
  200,
  0
);

INSERT INTO hospital_specialties (
  hospital_id,
  specialty_key,
  specialty_level,
  diversion_status
)
VALUES (
  'a0000000-0000-0000-0000-00000000d001'::uuid,
  'trauma',
  'T-II',
  'open'
);

COMMIT;

-- ═══════════════════════════════════════════════════════════════════════════════
-- PART 2 — DELETE  (copy from the line below through its COMMIT when removing the test hospital)
-- ═══════════════════════════════════════════════════════════════════════════════

BEGIN;

DELETE FROM route_suggestions
WHERE hospital_id = 'a0000000-0000-0000-0000-00000000d001'::uuid;

UPDATE routes
SET navigating_to_hospital_id = NULL
WHERE navigating_to_hospital_id = 'a0000000-0000-0000-0000-00000000d001'::uuid;

UPDATE routes
SET arrival_hospital_id = NULL
WHERE arrival_hospital_id = 'a0000000-0000-0000-0000-00000000d001'::uuid;

UPDATE users
SET hospital_id = NULL
WHERE hospital_id = 'a0000000-0000-0000-0000-00000000d001'::uuid;

DELETE FROM hospital_specialties
WHERE hospital_id = 'a0000000-0000-0000-0000-00000000d001'::uuid;

DELETE FROM hospitals
WHERE hospital_id = 'a0000000-0000-0000-0000-00000000d001'::uuid;

COMMIT;
