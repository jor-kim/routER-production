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

vi.mock("../lib/db", () => ({
  getPool: () => mockPool,
}));

vi.mock("../lib/auth", () => ({
  getCaller: (...args: unknown[]) => mockGetCaller(...args),
  getAppUserForCaller: (...args: unknown[]) => mockGetAppUserForCaller(...args),
  requireRole: (...args: unknown[]) => mockRequireRole(...args),
}));

import { handler } from "../handlers/routing";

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

describe("Routing handler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireRole.mockReturnValue(true);
    mockPool.connect.mockResolvedValue(mockClient);
  });

  it("returns 403 when creating route as non-driver", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub", email: "x@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({ userId: "u1", userType: "manager" });
    mockRequireRole.mockReturnValueOnce(false);

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/routes",
      body: JSON.stringify({ shiftId: "s1", lat: 1, lng: 2 }),
    });
    const result = await handler(event);
    expect(result.statusCode).toBe(403);
  });

  it("creates route and suggestions for driver shift", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d", email: "d@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({ userId: "u-d", userType: "driver" });
    mockPool.query.mockResolvedValueOnce({
      rows: [{ shift_id: "s1", user_id: "u-d", end_time: null, ambulance_id: "amb-1" }],
    });
    mockClient.query
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({
        rows: [{ route_id: "r1", shift_id: "s1", hospital_specialty: null, start_travel_time: "t", created_at: "c" }],
      })
      .mockResolvedValueOnce({ rows: [{ suggestion_id: "sg1" }] })
      .mockResolvedValueOnce(undefined);

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/routes",
      body: JSON.stringify({ shiftId: "s1", lat: 33.75, lng: -84.39 }),
    });
    const result = await handler(event);
    expect(result.statusCode).toBe(201);
    expect(JSON.parse(result.body).route_id).toBe("r1");
    expect(mockClient.release).toHaveBeenCalled();
  });

  it("filters suggestions to requested hospital ids when provided", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d", email: "d@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({ userId: "u-d", userType: "driver" });
    mockPool.query.mockResolvedValueOnce({
      rows: [{ shift_id: "s1", user_id: "u-d", end_time: null, ambulance_id: "amb-1" }],
    });
    mockClient.query
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({
        rows: [{ route_id: "r1", shift_id: "s1", hospital_specialty: null, start_travel_time: "t", created_at: "c" }],
      })
      .mockResolvedValueOnce({
        rows: [
          { suggestion_id: "sg1", hospital_id: "11111111-1111-1111-1111-111111111111" },
          { suggestion_id: "sg2", hospital_id: "22222222-2222-2222-2222-222222222222" },
        ],
      })
      .mockResolvedValueOnce(undefined);

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/routes",
      body: JSON.stringify({
        shiftId: "s1",
        lat: 33.75,
        lng: -84.39,
        hospitalIds: [
          "11111111-1111-1111-1111-111111111111",
          "22222222-2222-2222-2222-222222222222",
        ],
      }),
    });
    const result = await handler(event);
    expect(result.statusCode).toBe(201);

    const suggestionsCall = mockClient.query.mock.calls[2];
    expect(suggestionsCall?.[0]).toContain("h.hospital_id = ANY($3::uuid[])");
    expect(suggestionsCall?.[0]).not.toContain("LIMIT 10");
    expect(suggestionsCall?.[1]).toEqual([
      33.75,
      -84.39,
      [
        "11111111-1111-1111-1111-111111111111",
        "22222222-2222-2222-2222-222222222222",
      ],
    ]);
  });

  it("returns 403 when deleting route owned by another user", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d", email: "d@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({ userId: "u-d", userType: "driver" });
    mockPool.query.mockResolvedValueOnce({ rows: [] });

    const event = makeEvent({
      httpMethod: "DELETE",
      resource: "/routes/{id}",
      pathParameters: { id: "r-bad" },
    });
    const result = await handler(event);
    expect(result.statusCode).toBe(404);
  });

  it("returns latest suggestions for caller most recent route", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d", email: "d@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({ userId: "u-d", userType: "driver" });
    mockPool.query
      .mockResolvedValueOnce({ rows: [{ route_id: "r-new" }] })
      .mockResolvedValueOnce({
        rows: [
          {
            suggestion_id: "sg1",
            hospital_id: "h1",
            hospital_name: "A",
            suggestion_rank: 1,
            estimated_travel_minutes: 10,
            hospital_wall_time_minutes: 20,
            total_score: 30,
          },
        ],
      });

    const event = makeEvent({
      httpMethod: "GET",
      resource: "/routes/suggestions/latest",
    });
    const result = await handler(event);
    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body);
    expect(body.route_id).toBe("r-new");
    expect(body.suggestions).toHaveLength(1);
    expect(body.count).toBe(1);
    expect(body.suggestions[0].hospital_id).toBe("h1");
  });

  it("returns empty latest suggestions when user has no routes", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d", email: "d@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({ userId: "u-d", userType: "driver" });
    mockPool.query.mockResolvedValueOnce({ rows: [] });

    const event = makeEvent({
      httpMethod: "GET",
      resource: "/routes/suggestions/latest",
    });
    const result = await handler(event);
    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body);
    expect(body.route_id).toBeNull();
    expect(body.suggestions).toEqual([]);
    expect(body.count).toBe(0);
  });

  it("deletes route for owner", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d", email: "d@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({ userId: "u-d", userType: "driver" });
    mockPool.query
      .mockResolvedValueOnce({
        rows: [
          {
            route_id: "r1",
            shift_id: "s1",
            user_id: "u-d",
            shift_end: null,
            navigating_to_hospital_id: null,
            end_travel_time: null,
            dropped_off_patient_time: null,
          },
        ],
      })
      .mockResolvedValueOnce({ rowCount: 1 });

    const event = makeEvent({
      httpMethod: "DELETE",
      resource: "/routes/{id}",
      pathParameters: { id: "r1" },
    });
    const result = await handler(event);
    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body).deleted).toBe(true);
  });

  const routeRowForUpdate = (overrides: Record<string, unknown> = {}) => ({
    route_id: "r1",
    shift_id: "s1",
    navigating_to_hospital_id: "11111111-1111-1111-1111-111111111111",
    end_travel_time: null,
    dropped_off_patient_time: null,
    arrival_hospital_id: null,
    user_id: "u-d",
    shift_end: null,
    ...overrides,
  });

  it("returns 400 when both droppedOffPatientTime and dropoffOffsetSeconds are sent", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d", email: "d@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({ userId: "u-d", userType: "driver" });

    const event = makeEvent({
      httpMethod: "PUT",
      resource: "/routes/{id}",
      pathParameters: { id: "r1" },
      body: JSON.stringify({
        droppedOffPatientTime: "2026-01-01T00:00:00.000Z",
        dropoffOffsetSeconds: 60,
      }),
    });
    const result = await handler(event);
    expect(result.statusCode).toBe(400);
    expect(mockPool.connect).not.toHaveBeenCalled();
  });

  it("returns 400 when dropoffOffsetSeconds is out of range", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d", email: "d@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({ userId: "u-d", userType: "driver" });

    const event = makeEvent({
      httpMethod: "PUT",
      resource: "/routes/{id}",
      pathParameters: { id: "r1" },
      body: JSON.stringify({ dropoffOffsetSeconds: 48 * 60 * 60 + 1 }),
    });
    const result = await handler(event);
    expect(result.statusCode).toBe(400);
  });

  it("records arrival with server now() in SQL, ignoring client endTravelTime ISO", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d", email: "d@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({ userId: "u-d", userType: "driver" });
    mockClient.query
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ rows: [routeRowForUpdate()] })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce(undefined);

    const event = makeEvent({
      httpMethod: "PUT",
      resource: "/routes/{id}",
      pathParameters: { id: "r1" },
      body: JSON.stringify({ endTravelTime: "2099-01-01T00:00:00.000Z" }),
    });
    const result = await handler(event);
    expect(result.statusCode).toBe(200);
    const updateCall = mockClient.query.mock.calls.find(
      (c) => typeof c[0] === "string" && (c[0] as string).startsWith("UPDATE routes SET"),
    );
    expect(updateCall?.[0]).toContain("end_travel_time = now()");
    expect(updateCall?.[0]).not.toContain("2099");
  });

  it("returns duplicate when arrival is already recorded", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d", email: "d@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({ userId: "u-d", userType: "driver" });
    mockClient.query
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({
        rows: [routeRowForUpdate({ end_travel_time: new Date("2026-01-01T12:00:00Z") })],
      })
      .mockResolvedValueOnce(undefined);

    const event = makeEvent({
      httpMethod: "PUT",
      resource: "/routes/{id}",
      pathParameters: { id: "r1" },
      body: JSON.stringify({ endTravelTime: "2026-01-01T12:00:00.000Z" }),
    });
    const result = await handler(event);
    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body)).toEqual({ updated: true, duplicate: true });
    const updateCalls = mockClient.query.mock.calls.filter(
      (c) => typeof c[0] === "string" && (c[0] as string).startsWith("UPDATE routes"),
    );
    expect(updateCalls.length).toBe(0);
  });

  it("sets dropped_off from offset and updates hospital offload minutes", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d", email: "d@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({ userId: "u-d", userType: "driver" });
    const hid = "11111111-1111-1111-1111-111111111111";
    mockClient.query
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({
        rows: [
          routeRowForUpdate({
            end_travel_time: new Date("2026-01-01T12:00:00Z"),
            arrival_hospital_id: hid,
          }),
        ],
      })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce(undefined);

    const event = makeEvent({
      httpMethod: "PUT",
      resource: "/routes/{id}",
      pathParameters: { id: "r1" },
      body: JSON.stringify({ dropoffOffsetSeconds: 600 }),
    });
    const result = await handler(event);
    expect(result.statusCode).toBe(200);
    const routeUpdate = mockClient.query.mock.calls.find(
      (c) => typeof c[0] === "string" && (c[0] as string).includes("dropped_off_patient_time = end_travel_time"),
    );
    expect(routeUpdate?.[0]).toContain("INTERVAL '1 second'");
    expect(routeUpdate?.[1]).toEqual([600, "r1"]);
    const hospUpdate = mockClient.query.mock.calls.find(
      (c) => typeof c[0] === "string" && (c[0] as string).includes("UPDATE hospitals"),
    );
    expect(hospUpdate?.[1]).toEqual([10, hid]);
  });

  it("returns 400 for dropoffOffsetSeconds when arrival was never recorded", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d", email: "d@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({ userId: "u-d", userType: "driver" });
    const hid = "11111111-1111-1111-1111-111111111111";
    mockClient.query
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({
        rows: [
          routeRowForUpdate({
            navigating_to_hospital_id: hid,
            end_travel_time: null,
            arrival_hospital_id: null,
          }),
        ],
      })
      .mockResolvedValueOnce(undefined);

    const event = makeEvent({
      httpMethod: "PUT",
      resource: "/routes/{id}",
      pathParameters: { id: "r1" },
      body: JSON.stringify({ dropoffOffsetSeconds: 60 }),
    });
    const result = await handler(event);
    expect(result.statusCode).toBe(400);
  });

  it("returns duplicate when drop-off was already recorded", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d", email: "d@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({ userId: "u-d", userType: "driver" });
    mockClient.query
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({
        rows: [
          routeRowForUpdate({
            end_travel_time: new Date("2026-01-01T12:00:00Z"),
            arrival_hospital_id: "11111111-1111-1111-1111-111111111111",
            dropped_off_patient_time: new Date("2026-01-01T13:00:00Z"),
          }),
        ],
      })
      .mockResolvedValueOnce(undefined);

    const event = makeEvent({
      httpMethod: "PUT",
      resource: "/routes/{id}",
      pathParameters: { id: "r1" },
      body: JSON.stringify({ dropoffOffsetSeconds: 120 }),
    });
    const result = await handler(event);
    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body)).toEqual({ updated: true, duplicate: true });
  });
});
