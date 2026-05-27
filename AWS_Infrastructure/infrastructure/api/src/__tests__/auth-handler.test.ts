import { beforeEach, describe, expect, it, vi } from "vitest";
import type { APIGatewayProxyEvent } from "aws-lambda";

const mockClient = {
  query: vi.fn(),
  release: vi.fn(),
};

const mockPool = {
  query: vi.fn(),
  connect: vi.fn(() => mockClient),
};

const mockGetCaller = vi.fn();
const mockGetAppUserForCaller = vi.fn();

vi.mock("../lib/db", () => ({
  getPool: () => mockPool,
}));

vi.mock("../lib/auth", () => ({
  getCaller: (...args: unknown[]) => mockGetCaller(...args),
  getAppUserForCaller: (...args: unknown[]) => mockGetAppUserForCaller(...args),
}));

vi.mock("../lib/requiredSchema", () => ({
  checkRequiredPublicTables: vi.fn().mockResolvedValue({ schemaOk: true, missingTables: [], presentTables: ["contracts", "users"] }),
}));

vi.mock("../auth/cognito", () => ({
  ensureUserInGroup: vi.fn().mockResolvedValue(undefined),
}));

import { handler } from "../handlers/auth";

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

describe("Auth handler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ── GET /health ───────────────────────────────────────────

  it("handles GET /health", async () => {
    const event = makeEvent({ httpMethod: "GET", resource: "/health" });
    const result = await handler(event);
    const body = JSON.parse(result.body);

    expect(result.statusCode).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.timestamp).toBeTypeOf("string");
  });

  // ── POST /auth/validate-key ───────────────────────────────

  it("returns 400 for validate-key without key", async () => {
    const event = makeEvent({
      httpMethod: "POST",
      resource: "/auth/validate-key",
      body: JSON.stringify({}),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(400);
    expect(result.body).toContain("key is required");
  });

  it("returns success for valid signup key including bound email", async () => {
    mockPool.query.mockResolvedValueOnce({
      rows: [
        {
          contract_id: "c-1",
          generated_keys: [
            { key: "A7B8-C9D0", user_type: "driver", email: "driver@test.com", is_used: false },
          ],
        },
      ],
    });

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/auth/validate-key",
      body: JSON.stringify({ key: "A7B8-C9D0" }),
    });

    const result = await handler(event);
    const body = JSON.parse(result.body);
    expect(result.statusCode).toBe(200);
    expect(body).toEqual({
      valid: true,
      userType: "driver",
      email: "driver@test.com",
      contractId: "c-1",
    });
  });

  it("returns 400 for already-used key", async () => {
    mockPool.query.mockResolvedValueOnce({
      rows: [
        {
          contract_id: "c-1",
          generated_keys: [
            { key: "USED-KEY", user_type: "driver", email: "x@test.com", is_used: true },
          ],
        },
      ],
    });

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/auth/validate-key",
      body: JSON.stringify({ key: "USED-KEY" }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(400);
    expect(result.body).toContain("Key already used");
  });

  it("returns 400 for completely invalid key", async () => {
    mockPool.query.mockResolvedValueOnce({ rows: [] });

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/auth/validate-key",
      body: JSON.stringify({ key: "NONEXISTENT" }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(400);
    expect(result.body).toContain("Invalid key");
  });

  // ── GET /auth/me ──────────────────────────────────────────

  it("returns 400 for /auth/me when auth claims are missing", async () => {
    mockGetCaller.mockReturnValueOnce(null);

    const event = makeEvent({
      httpMethod: "GET",
      resource: "/auth/me",
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(400);
    expect(result.body).toContain("Missing auth claims");
  });

  it("returns user profile from /auth/me", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-1", email: "driver@example.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({
      userId: "u-1",
      cognitoSub: "sub-1",
      name: "Driver One",
      email: "driver@example.com",
      userType: "driver",
      contractId: "c-1",
      hospitalId: null,
    });

    const event = makeEvent({
      httpMethod: "GET",
      resource: "/auth/me",
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body).user_id).toBe("u-1");
  });

  it("returns 404 for /auth/me when user not registered", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-new", email: "new@example.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce(null);

    const event = makeEvent({ httpMethod: "GET", resource: "/auth/me" });

    const result = await handler(event);
    expect(result.statusCode).toBe(404);
    expect(result.body).toContain("not registered");
  });

  // ── POST /auth/register ───────────────────────────────────

  it("returns 400 for register without key or name", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-1", email: "x@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce(null);

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/auth/register",
      body: JSON.stringify({ key: "MYKEY" }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(400);
    expect(result.body).toContain("key and name are required");
  });

  it("returns 400 for register when user already exists", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-1", email: "x@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce({ userId: "u-existing" });

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/auth/register",
      body: JSON.stringify({ key: "MYKEY", name: "Test" }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(400);
    expect(result.body).toContain("already registered");
  });

  it("rejects register when email does not match invite email", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-1", email: "wrong@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce(null);
    mockPool.query.mockResolvedValueOnce({
      rows: [
        {
          contract_id: "c-1",
          generated_keys: [
            { key: "BOUND-KEY", user_type: "driver", email: "correct@test.com", is_used: false },
          ],
          max_users: 10,
          current_num_users: 0,
        },
      ],
    });

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/auth/register",
      body: JSON.stringify({ key: "BOUND-KEY", name: "Wrong Person" }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(403);
    expect(result.body).toContain("different email");
  });

  it("rejects register when contract max_users is reached", async () => {
    mockGetCaller.mockReturnValueOnce({ sub: "sub-1", email: "driver@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce(null);
    mockPool.query.mockResolvedValueOnce({
      rows: [
        {
          contract_id: "c-1",
          generated_keys: [
            { key: "FULL-KEY", user_type: "driver", email: "driver@test.com", is_used: false },
          ],
          max_users: 5,
          current_num_users: 5,
        },
      ],
    });

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/auth/register",
      body: JSON.stringify({ key: "FULL-KEY", name: "Driver" }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(400);
    expect(result.body).toContain("maximum number of users");
  });

  it("registers driver and marks key as used", async () => {
    const keys = [
      { key: "DRIVER-KEY", user_type: "driver", email: "driver@test.com", is_used: false },
    ];
    mockGetCaller.mockReturnValueOnce({ sub: "sub-d1", email: "driver@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce(null);
    mockPool.query.mockResolvedValueOnce({
      rows: [
        {
          contract_id: "c-1",
          generated_keys: keys,
          max_users: 10,
          current_num_users: 2,
        },
      ],
    });

    mockClient.query
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({
        rows: [
          {
            user_id: "u-new",
            cognito_sub: "sub-d1",
            name: "New Driver",
            email: "driver@test.com",
            user_type: "driver",
            contract_id: "c-1",
            hospital_id: null,
            created_at: "2026-03-30T00:00:00Z",
          },
        ],
      }) // INSERT user
      .mockResolvedValueOnce({}) // UPDATE keys + count
      .mockResolvedValueOnce({}); // COMMIT

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/auth/register",
      body: JSON.stringify({ key: "DRIVER-KEY", name: "New Driver" }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(201);
    const body = JSON.parse(result.body);
    expect(body.user_id).toBe("u-new");
    expect(body.user_type).toBe("driver");
  });

  it("sets main_contact_user_id when first manager registers", async () => {
    const keys = [
      { key: "MGR-KEY", user_type: "manager", email: "mgr@test.com", is_used: false },
    ];
    mockGetCaller.mockReturnValueOnce({ sub: "sub-m1", email: "mgr@test.com" });
    mockGetAppUserForCaller.mockResolvedValueOnce(null);
    mockPool.query.mockResolvedValueOnce({
      rows: [
        {
          contract_id: "c-1",
          generated_keys: keys,
          max_users: 10,
          current_num_users: 0,
        },
      ],
    });

    mockClient.query
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({
        rows: [
          {
            user_id: "u-mgr",
            cognito_sub: "sub-m1",
            name: "Manager",
            email: "mgr@test.com",
            user_type: "manager",
            contract_id: "c-1",
            hospital_id: null,
            created_at: "2026-03-30T00:00:00Z",
          },
        ],
      }) // INSERT user
      .mockResolvedValueOnce({}) // UPDATE keys + count
      .mockResolvedValueOnce({
        rows: [{ main_contact_user_id: null }],
      }) // SELECT main_contact
      .mockResolvedValueOnce({}) // UPDATE main_contact
      .mockResolvedValueOnce({}); // COMMIT

    const event = makeEvent({
      httpMethod: "POST",
      resource: "/auth/register",
      body: JSON.stringify({ key: "MGR-KEY", name: "Manager" }),
    });

    const result = await handler(event);
    expect(result.statusCode).toBe(201);

    const updateCall = mockClient.query.mock.calls.find(
      (c: unknown[]) => typeof c[0] === "string" && (c[0] as string).includes("main_contact_user_id"),
    );
    expect(updateCall).toBeDefined();
  });
});
