import { beforeEach, describe, expect, it, vi } from "vitest";
import type { APIGatewayProxyEvent } from "aws-lambda";

const mockPool = {
  query: vi.fn(),
  connect: vi.fn(),
};

const mockClient = {
  query: vi.fn(),
  release: vi.fn(),
};

const mockGetCaller = vi.fn();
const mockGetAppUserForCaller = vi.fn();
const mockRequireRole = vi.fn();
const mockRequireCallerGroup = vi.fn();

vi.mock("../lib/db", () => ({
  getPool: () => mockPool,
}));

vi.mock("../lib/auth", () => ({
  getCaller: (...args: unknown[]) => mockGetCaller(...args),
  getAppUserForCaller: (...args: unknown[]) => mockGetAppUserForCaller(...args),
  requireRole: (...args: unknown[]) => mockRequireRole(...args),
  requireCallerGroup: (...args: unknown[]) => mockRequireCallerGroup(...args),
}));

import { handler } from "../handlers/shifts";

function makeEvent(partial: Partial<APIGatewayProxyEvent>): APIGatewayProxyEvent {
  return {
    body: null,
    headers: {},
    multiValueHeaders: {},
    httpMethod: "GET",
    isBase64Encoded: false,
    path: "/",
    pathParameters: null,
    queryStringParameters: null,
    multiValueQueryStringParameters: null,
    stageVariables: null,
    requestContext: {} as APIGatewayProxyEvent["requestContext"],
    resource: "/",
    ...partial,
  };
}

describe("Shifts handler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPool.query.mockReset();
    mockClient.query.mockReset();
    mockRequireCallerGroup.mockReturnValue(true);
    mockPool.connect.mockResolvedValue(mockClient);
  });

  // ── POST /shifts ──────────────────────────────────────────

  it("returns 403 when unauthenticated user tries to create shift", async () => {
    mockGetCaller.mockReturnValueOnce(null);

    const event = makeEvent({ httpMethod: "POST", resource: "/shifts" });
    const result = await handler(event);

    expect(result.statusCode).toBe(403);
  });

  it("returns 403 when non-driver tries to create shift", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-mgr", email: "mgr@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({
      userId: "u-mgr",
      userType: "manager",
      contractId: "c-1",
    });
    mockRequireRole.mockReturnValueOnce(false);

    const event = makeEvent({ httpMethod: "POST", resource: "/shifts" });
    const result = await handler(event);

    expect(result.statusCode).toBe(403);
    expect(result.body).toContain("Only drivers");
  });

  it("returns 400 when vehicleNumber is missing", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d", email: "d@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({
      userId: "u-driver",
      userType: "driver",
      contractId: "c-1",
    });
    mockRequireRole.mockReturnValueOnce(true);
    mockPool.query.mockResolvedValueOnce({ rows: [] });

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/shifts",
      body: JSON.stringify({}),
    });
    const result = await handler(event);
    expect(result.statusCode).toBe(400);
    expect(result.body).toContain("vehicleNumber");
  });

  it("returns 400 when driver has no contract", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d", email: "d@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({
      userId: "u-driver",
      userType: "driver",
      contractId: null,
    });
    mockRequireRole.mockReturnValueOnce(true);
    mockPool.query.mockResolvedValueOnce({ rows: [] });

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/shifts",
      body: JSON.stringify({ vehicleNumber: "A-1" }),
    });
    const result = await handler(event);
    expect(result.statusCode).toBe(400);
    expect(result.body).toContain("contract");
  });

  it("returns 400 when driver already has an active shift", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d", email: "d@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({
      userId: "u-driver",
      userType: "driver",
      contractId: "c-1",
    });
    mockRequireRole.mockReturnValueOnce(true);
    mockPool.query.mockResolvedValueOnce({
      rows: [{ shift_id: "s-existing" }],
    });

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/shifts",
      body: JSON.stringify({ vehicleNumber: "A-1" }),
    });
    const result = await handler(event);

    expect(result.statusCode).toBe(400);
    expect(result.body).toContain("already have an active shift");
  });

  it("creates ambulance and shift with vehicleNumber", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d", email: "d@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({
      userId: "u-driver",
      userType: "driver",
      contractId: "c-1",
    });
    mockRequireRole.mockReturnValueOnce(true);
    mockPool.query.mockResolvedValueOnce({ rows: [] });
    mockClient.query
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ rows: [{ ambulance_id: "amb-new" }] })
      .mockResolvedValueOnce({
        rows: [
          {
            shift_id: "s-new",
            user_id: "u-driver",
            ambulance_id: "amb-new",
            start_time: "2026-03-30T10:00:00Z",
            end_time: null,
          },
        ],
      })
      .mockResolvedValueOnce(undefined);

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/shifts",
      body: JSON.stringify({ vehicleNumber: "Medic 42" }),
    });
    const result = await handler(event);

    expect(result.statusCode).toBe(201);
    const body = JSON.parse(result.body);
    expect(body.shift_id).toBe("s-new");
    expect(body.ambulance_id).toBe("amb-new");
    expect(mockPool.connect).toHaveBeenCalled();
    expect(mockClient.release).toHaveBeenCalled();
  });

  // ── GET /shifts ───────────────────────────────────────────

  it("returns caller-only shifts for non-privileged user", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-driver", email: "driver@example.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({
      userId: "u-driver",
      userType: "driver",
      contractId: "c-1",
    });
    mockRequireRole.mockReturnValueOnce(false);
    mockPool.query.mockResolvedValueOnce({
      rows: [
        {
          shift_id: "s-1",
          user_id: "u-driver",
          ambulance_id: null,
          start_time: "2026-03-27T10:00:00Z",
          end_time: null,
        },
      ],
    });

    const event = makeEvent({
      httpMethod: "GET",
      resource: "/shifts",
      queryStringParameters: { all: "true" },
    });
    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    expect(mockPool.query).toHaveBeenCalledWith(expect.stringContaining("WHERE user_id = $1"), ["u-driver"]);
  });

  it("returns all shifts when admin passes ?all=true", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-admin", email: "admin@example.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({
      userId: "u-admin",
      userType: "admin",
      contractId: null,
    });
    mockRequireRole.mockReturnValueOnce(true);
    mockPool.query.mockResolvedValueOnce({
      rows: [{ shift_id: "s-1", user_id: "u-driver", name: "Driver One" }],
    });

    const event = makeEvent({
      httpMethod: "GET",
      resource: "/shifts",
      queryStringParameters: { all: "true" },
    });
    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    expect(mockPool.query).toHaveBeenCalledWith(
      expect.stringContaining("FROM shifts s JOIN users u ON u.user_id = s.user_id"),
      [],
    );
  });

  // ── GET /shifts/active ────────────────────────────────────

  it("returns active shift for driver", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d", email: "d@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({ userId: "u-d", userType: "driver" });
    mockPool.query.mockResolvedValueOnce({
      rows: [
        {
          shift_id: "s-active",
          user_id: "u-d",
          ambulance_id: "amb-1",
          start_time: "2026-03-30T08:00:00Z",
          end_time: null,
        },
      ],
    });

    const event = makeEvent({ httpMethod: "GET", resource: "/shifts/active" });
    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body).shift_id).toBe("s-active");
  });

  it("returns 404 when no active shift", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d", email: "d@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({ userId: "u-d", userType: "driver" });
    mockPool.query.mockResolvedValueOnce({ rows: [] });

    const event = makeEvent({ httpMethod: "GET", resource: "/shifts/active" });
    const result = await handler(event);

    expect(result.statusCode).toBe(404);
    expect(result.body).toContain("No active shift");
  });

  // ── PUT /shifts/:id ───────────────────────────────────────

  it("ends a shift when called by owner", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d", email: "d@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({ userId: "u-driver", userType: "driver", contractId: "c-1" });
    mockRequireRole.mockReturnValueOnce(false);

    mockPool.query.mockResolvedValueOnce({
      rows: [{ shift_id: "s-1", user_id: "u-driver", contract_id: "c-1" }],
    });
    mockClient.query
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ rowCount: 0, rows: [] })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [
          {
            shift_id: "s-1",
            user_id: "u-driver",
            ambulance_id: "amb-1",
            start_time: "2026-03-27T10:00:00Z",
            end_time: "2026-03-27T14:00:00Z",
          },
        ],
      })
      .mockResolvedValueOnce(undefined);

    const event = makeEvent({
      httpMethod: "PUT",
      resource: "/shifts/{id}",
      pathParameters: { id: "s-1" },
      body: JSON.stringify({ endTime: "2026-03-27T14:00:00Z" }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body).shift_id).toBe("s-1");
    expect(mockClient.query).toHaveBeenCalledWith(
      expect.stringContaining("DELETE FROM routes"),
      ["s-1"],
    );
  });

  it("returns 403 when non-owner non-admin tries to end shift", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-other", email: "other@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({ userId: "u-other", userType: "driver", contractId: "c-1" });
    mockRequireRole.mockReturnValueOnce(false);

    mockPool.query.mockResolvedValueOnce({
      rows: [{ shift_id: "s-1", user_id: "u-different", contract_id: "c-1" }],
    });

    const event = makeEvent({
      httpMethod: "PUT",
      resource: "/shifts/{id}",
      pathParameters: { id: "s-1" },
      body: JSON.stringify({}),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(403);
  });
});
