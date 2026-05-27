import type { APIGatewayProxyEvent } from "aws-lambda";
import { getPool } from "./db";

export interface CallerIdentity {
  /** Cognito user sub (UUID) */
  sub: string;
  email: string;
  groups: string[];
}

export interface AppUser {
  userId: string;
  cognitoSub: string;
  name: string;
  email: string;
  userType: "admin" | "manager" | "driver" | "hospital";
  contractId: string | null;
  hospitalId: string | null;
}

/**
 * Extract the Cognito identity from API Gateway authorizer claims.
 * Returns null for unauthenticated (public) routes.
 */
export function getCaller(event: APIGatewayProxyEvent): CallerIdentity | null {
  const claims = event.requestContext.authorizer?.claims;
  if (!claims) return null;
  const sub = claims.sub as string | undefined;

  let email = claims.email as string | undefined;
  if (!email) {
    const username = claims["cognito:username"] as string | undefined;
    // Only fallback if the username looks like an email (not a UUID).
    if (username && username.includes("@")) {
      email = username;
    }
  }

  const groupsRaw = claims["cognito:groups"] as string | string[] | undefined;
  const groups =
    typeof groupsRaw === "string"
      ? groupsRaw.split(",").map((s) => s.trim()).filter(Boolean)
      : Array.isArray(groupsRaw)
        ? groupsRaw
        : [];

  // We require 'sub' for all authenticated callers.
  // 'email' is preferred but if missing we still return the sub to allow sub-based lookups.
  if (!sub) return null;

  return { sub, email: email ?? "", groups };
}

export function requireCallerGroup(caller: CallerIdentity, ...allowed: string[]): boolean {
  return caller.groups.some((g) => allowed.includes(g));
}

/**
 * Look up the full app user from the DB using the Cognito sub.
 * Returns null if the user hasn't completed /auth/register yet.
 */
export async function getAppUser(sub: string): Promise<AppUser | null> {
  const { rows } = await getPool().query(
    `SELECT user_id, cognito_sub, name, email, user_type, contract_id, hospital_id
     FROM users WHERE cognito_sub = $1`,
    [sub],
  );
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    userId: r.user_id,
    cognitoSub: r.cognito_sub,
    name: r.name,
    email: r.email,
    userType: r.user_type,
    contractId: r.contract_id,
    hospitalId: r.hospital_id,
  };
}

/**
 * Preferred lookup for authenticated requests.
 *
 * 1) Primary: match by cognito_sub (normal path after /auth/register).
 * 2) Fallback: match by email (useful for seeded/admin accounts).
 *    - If we find an email match with NULL cognito_sub, we backfill it so future lookups are by sub.
 */
export async function getAppUserForCaller(caller: CallerIdentity): Promise<AppUser | null> {
  const bySub = await getAppUser(caller.sub);
  if (bySub) return bySub;

  const { rows } = await getPool().query(
    `SELECT user_id, cognito_sub, name, email, user_type, contract_id, hospital_id
     FROM users WHERE lower(email) = lower($1)`,
    [caller.email],
  );
  if (rows.length === 0) return null;

  const r = rows[0];

  // Backfill cognito_sub if missing (seeded user) so future lookups are fast and stable.
  if (!r.cognito_sub) {
    await getPool().query(`UPDATE users SET cognito_sub = $1 WHERE user_id = $2 AND cognito_sub IS NULL`, [
      caller.sub,
      r.user_id,
    ]);
    r.cognito_sub = caller.sub;
  }

  return {
    userId: r.user_id,
    cognitoSub: r.cognito_sub,
    name: r.name,
    email: r.email,
    userType: r.user_type,
    contractId: r.contract_id,
    hospitalId: r.hospital_id,
  };
}

export function requireRole(user: AppUser, ...allowed: AppUser["userType"][]): boolean {
  return allowed.includes(user.userType);
}
