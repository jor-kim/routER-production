import { describe, expect, it } from "vitest";
import { badRequest, created, ok } from "../lib/response";

describe("response helpers", () => {
  it("returns 200 JSON response from ok()", () => {
    const result = ok({ hello: "world" });

    expect(result.statusCode).toBe(200);
    expect(result.headers?.["Access-Control-Allow-Origin"]).toBe("*");
    expect(result.body).toBe(JSON.stringify({ hello: "world" }));
  });

  it("returns 201 from created()", () => {
    const result = created({ id: "123" });

    expect(result.statusCode).toBe(201);
    expect(result.body).toBe(JSON.stringify({ id: "123" }));
  });

  it("returns error envelope from badRequest()", () => {
    const result = badRequest("missing field");

    expect(result.statusCode).toBe(400);
    expect(result.body).toBe(JSON.stringify({ error: "missing field" }));
  });
});
