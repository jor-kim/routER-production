/**
 * Shared domain types that mirror the DB schema.
 * Keep aligned with the mobile app's src/types/index.ts.
 */

export type UserType = "admin" | "manager" | "driver" | "hospital";

export type DiversionStatus = "open" | "divert" | "closed";

export type MovementStatus = "En route" | "At hospital" | "Patient dropped off";

export type SpecialtyKey =
  | "trauma"
  | "burn"
  | "stemi"
  | "stroke"
  | "pediatric"
  | "obgyn"
  | "neonatal";

export const VALID_SPECIALTY_LEVELS: Record<SpecialtyKey, string[] | null> = {
  trauma: ["T-I", "T-II", "T-III", "T-IV"],
  burn: null,
  stemi: ["C-I", "C-II", "C-III"],
  stroke: ["CSC", "TCSC", "PPSC", "PSC", "ASRC", "RTSC"],
  pediatric: ["P-I", "P-II", "P-III"],
  obgyn: ["M-I", "M-II", "M-III", "M-IV"],
  neonatal: ["Neo-I", "Neo-II", "Neo-III", "Neo-IV"],
};

export interface HospitalRow {
  hospital_id: string;
  hospital_name: string;
  lat: number;
  lng: number;
  address: string | null;
  geofence_radius_meters: number | null;
  er_wall_time_minutes: number;
  phone_number: string | null;
  en_route_num: number;
  at_hospital_num: number;
}

export interface RouteSuggestionRow {
  suggestion_id: string;
  route_id: string;
  hospital_id: string;
  suggestion_rank: number;
  estimated_travel_minutes: number;
  hospital_wall_time_minutes: number;
  total_score: number;
}
