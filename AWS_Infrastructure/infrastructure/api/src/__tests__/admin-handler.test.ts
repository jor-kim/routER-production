import { beforeEach, describe, expect, it, vi } from "vitest";
import type { APIGatewayProxyEvent } from "aws-lambda";

const mockPool = {
  query: vi.fn(),
  connect: vi.fn(),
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

vi.mock("../auth/cognito", () => ({
  deleteCognitoUser: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../lib/adminDbPreview", () => ({
  buildAdminPreviewLookups: vi.fn().mockResolvedValue({}),
  pickOrderByColumn: vi.fn().mockReturnValue("created_at"),
}));

import { handler } from "../handlers/admin";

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

function adminUser() {
  return {
    userId: "u-admin",
    userType: "admin",
    contractId: null,
    hospitalId: null,
  };
}

function managerUser(contractId = "c-1") {
  return {
    userId: "u-mgr",
    userType: "manager",
    contractId,
    hospitalId: null,
  };
}

describe("Admin handler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireCallerGroup.mockReturnValue(true);
  });

  // ── POST /contracts (create contract → auto-generate manager invite) ──

  it("returns 403 when non-admin tries to create contract", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-mgr", email: "mgr@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce(managerUser());
    mockRequireRole.mockReturnValueOnce(false);

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/contracts",
      body: JSON.stringify({ agencyName: "Test Agency", mainContactEmail: "mgr@test.com" }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(403);
  });

  it("returns 400 when agencyName is missing", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-admin", email: "a@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce(adminUser());
    mockRequireRole.mockReturnValueOnce(true);

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/contracts",
      body: JSON.stringify({ mainContactEmail: "mgr@test.com" }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(400);
    expect(result.body).toContain("agencyName is required");
  });

  it("returns 400 when mainContactEmail is missing", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-admin", email: "a@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce(adminUser());
    mockRequireRole.mockReturnValueOnce(true);

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/contracts",
      body: JSON.stringify({ agencyName: "Test Agency" }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(400);
    expect(result.body).toContain("mainContactEmail is required");
  });

  it("creates contract with auto-generated manager invite key", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-admin", email: "a@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce(adminUser());
    mockRequireRole.mockReturnValueOnce(true);

    const fakeContract = {
      contract_id: "c-new",
      agency_name: "New Agency",
      generated_keys: [],
      main_contact_user_id: null,
    };
    mockPool.query
      .mockResolvedValueOnce({ rows: [] }) // no pending invite for main contact email
      .mockResolvedValueOnce({ rows: [fakeContract] });

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/contracts",
      body: JSON.stringify({
        agencyName: "New Agency",
        mainContactEmail: "mgr@newagency.com",
        maxUsers: 15,
      }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(201);

    const body = JSON.parse(result.body);
    expect(body.inviteKey).toBeTypeOf("string");
    expect(body.inviteKey.length).toBeGreaterThan(0);
    expect(body.inviteEmail).toBe("mgr@newagency.com");
    expect(body.contract).toBeDefined();

    const insertCall = mockPool.query.mock.calls[1];
    expect(insertCall[0]).toContain("INSERT INTO contracts");
    const generatedKeysArg = insertCall[1]?.[5];
    const parsedKeys = JSON.parse(generatedKeysArg as string);
    expect(parsedKeys).toHaveLength(1);
    expect(parsedKeys[0].user_type).toBe("manager");
    expect(parsedKeys[0].email).toBe("mgr@newagency.com");
    expect(parsedKeys[0].is_used).toBe(false);
  });

  it("returns 400 when main contact email already has a pending invite on another contract", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-admin", email: "a@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce(adminUser());
    mockRequireRole.mockReturnValueOnce(true);

    mockPool.query.mockResolvedValueOnce({
      rows: [{ contract_id: "c-existing", agency_name: "Other Agency" }],
    });

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/contracts",
      body: JSON.stringify({
        agencyName: "New Agency",
        mainContactEmail: "taken@example.com",
      }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(400);
    expect(result.body).toContain("pending invite");
    expect(result.body).toContain("Other Agency");
  });

  // ── POST /contracts/:id/invite (manager invites user) ─────

  it("returns 403 when driver tries to invite", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d", email: "d@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({
      userId: "u-d",
      userType: "driver",
      contractId: "c-1",
    });
    mockRequireRole.mockReturnValueOnce(false);

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/contracts/{id}/invite",
      pathParameters: { id: "c-1" },
      body: JSON.stringify({ email: "new@test.com", userType: "driver" }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(403);
  });

  it("returns 403 when manager invites for different contract", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-mgr", email: "mgr@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce(managerUser("c-1"));

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/contracts/{id}/invite",
      pathParameters: { id: "c-OTHER" },
      body: JSON.stringify({ email: "new@test.com", userType: "driver" }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(403);
    expect(result.body).toContain("own contract");
  });

  it("returns 400 for invalid userType in invite", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-mgr", email: "mgr@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce(managerUser("c-1"));
    mockRequireRole.mockReturnValueOnce(true);

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/contracts/{id}/invite",
      pathParameters: { id: "c-1" },
      body: JSON.stringify({ email: "new@test.com", userType: "admin" }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(400);
    expect(result.body).toContain("userType must be");
  });

  it("returns 400 when contract is at max users", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-mgr", email: "mgr@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce(managerUser("c-1"));
    mockRequireRole.mockReturnValueOnce(true);

    mockPool.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [
          {
            contract_id: "c-1",
            max_users: 5,
            current_num_users: 5,
            generated_keys: [],
          },
        ],
      });

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/contracts/{id}/invite",
      pathParameters: { id: "c-1" },
      body: JSON.stringify({ email: "new@test.com", userType: "driver" }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(400);
    expect(result.body).toContain("maximum users");
  });

  it("returns 201 with existing key when same email and userType already has an unused invite", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-mgr", email: "mgr@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce(managerUser("c-1"));
    mockRequireRole.mockReturnValueOnce(true);

    mockPool.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [
          {
            contract_id: "c-1",
            max_users: 10,
            current_num_users: 2,
            generated_keys: [
              { key: "EXISTING", user_type: "driver", email: "dup@test.com", is_used: false },
            ],
          },
        ],
      });

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/contracts/{id}/invite",
      pathParameters: { id: "c-1" },
      body: JSON.stringify({ email: "dup@test.com", userType: "driver" }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(201);
    const body = JSON.parse(result.body);
    expect(body.inviteKey).toBe("EXISTING");
    expect(body.reusedExistingInvite).toBe(true);
  });

  it("returns 400 when unused invite exists for same email but different userType", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-mgr", email: "mgr@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce(managerUser("c-1"));
    mockRequireRole.mockReturnValueOnce(true);

    mockPool.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [
          {
            contract_id: "c-1",
            max_users: 10,
            current_num_users: 2,
            generated_keys: [
              { key: "EXISTING", user_type: "driver", email: "dup@test.com", is_used: false },
            ],
          },
        ],
      });

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/contracts/{id}/invite",
      pathParameters: { id: "c-1" },
      body: JSON.stringify({ email: "dup@test.com", userType: "manager" }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(400);
    expect(result.body).toContain("driver");
  });

  it("returns 400 when another contract already has a pending invite for the same email", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-mgr", email: "mgr@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce(managerUser("c-1"));
    mockRequireRole.mockReturnValueOnce(true);

    mockPool.query.mockResolvedValueOnce({
      rows: [{ contract_id: "c-2", agency_name: "Other EMS" }],
    });

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/contracts/{id}/invite",
      pathParameters: { id: "c-1" },
      body: JSON.stringify({ email: "shared@example.com", userType: "driver" }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(400);
    expect(result.body).toContain("another contract");
    expect(result.body).toContain("Other EMS");
  });

  it("creates invite with new key for valid request", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-mgr", email: "mgr@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce(managerUser("c-1"));
    mockRequireRole.mockReturnValueOnce(true);

    mockPool.query
      .mockResolvedValueOnce({ rows: [] }) // cross-contract pending invite check
      .mockResolvedValueOnce({
        rows: [
          {
            contract_id: "c-1",
            max_users: 10,
            current_num_users: 2,
            generated_keys: [],
          },
        ],
      }) // SELECT contract
      .mockResolvedValueOnce({}); // UPDATE keys

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/contracts/{id}/invite",
      pathParameters: { id: "c-1" },
      body: JSON.stringify({ email: "newdriver@test.com", userType: "driver" }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(201);

    const body = JSON.parse(result.body);
    expect(body.inviteKey).toBeTypeOf("string");
    expect(body.inviteKey.length).toBeGreaterThan(0);
    expect(body.email).toBe("newdriver@test.com");
    expect(body.userType).toBe("driver");
    expect(body.contractId).toBe("c-1");
  });

  // ── POST /ambulances/:id/telemetry ────────────────────────

  it("returns 403 when non-driver posts telemetry", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-mgr", email: "mgr@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce(managerUser("c-1"));

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/ambulances/{id}/telemetry",
      pathParameters: { id: "amb-1" },
      body: JSON.stringify({ lat: 33.75, lng: -84.39 }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(403);
    expect(result.body).toContain("Only drivers");
  });

  it("returns 403 when driver has no active shift", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d", email: "d@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({
      userId: "u-d",
      userType: "driver",
      contractId: "c-1",
    });
    mockPool.query.mockResolvedValueOnce({ rows: [] }); // no active shift

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/ambulances/{id}/telemetry",
      pathParameters: { id: "amb-1" },
      body: JSON.stringify({ lat: 33.75, lng: -84.39 }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(403);
    expect(result.body).toContain("active shift");
  });

  it("accepts telemetry from driver with active shift and no recent ping", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d", email: "d@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({
      userId: "u-d",
      userType: "driver",
      contractId: "c-1",
    });
    mockPool.query
      .mockResolvedValueOnce({ rows: [{ shift_id: "s-active" }] }) // active shift exists
      .mockResolvedValueOnce({ rows: [] }) // no recent telemetry
      .mockResolvedValueOnce({}) // INSERT telemetry
      .mockResolvedValueOnce({}); // UPDATE ambulance location

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/ambulances/{id}/telemetry",
      pathParameters: { id: "amb-1" },
      body: JSON.stringify({ lat: 33.75, lng: -84.39 }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(201);
    expect(JSON.parse(result.body).recorded).toBe(true);
  });

  it("rejects telemetry when last ping was less than 30 seconds ago", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d", email: "d@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({
      userId: "u-d",
      userType: "driver",
      contractId: "c-1",
    });
    mockPool.query
      .mockResolvedValueOnce({ rows: [{ shift_id: "s-active" }] }) // active shift
      .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }); // recent telemetry exists

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/ambulances/{id}/telemetry",
      pathParameters: { id: "amb-1" },
      body: JSON.stringify({ lat: 33.75, lng: -84.39 }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(400);
    expect(result.body).toContain("too frequent");
  });

  it("returns 400 when lat/lng missing from telemetry", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d", email: "d@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({
      userId: "u-d",
      userType: "driver",
      contractId: "c-1",
    });
    mockPool.query.mockResolvedValueOnce({ rows: [{ shift_id: "s-active" }] });

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/ambulances/{id}/telemetry",
      pathParameters: { id: "amb-1" },
      body: JSON.stringify({}),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(400);
    expect(result.body).toContain("lat and lng are required");
  });

  it("resolves self telemetry to shift ambulance_id", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d", email: "d@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({
      userId: "u-d",
      userType: "driver",
      contractId: "c-1",
    });
    mockPool.query
      .mockResolvedValueOnce({ rows: [{ shift_id: "s-active" }] })
      .mockResolvedValueOnce({ rows: [{ ambulance_id: "amb-self" }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({});

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/ambulances/{id}/telemetry",
      pathParameters: { id: "self" },
      body: JSON.stringify({ lat: 33.75, lng: -84.39 }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(201);
  });
});
