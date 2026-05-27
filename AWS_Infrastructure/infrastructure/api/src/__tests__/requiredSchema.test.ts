import { describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import { checkRequiredPublicTables, REQUIRED_PUBLIC_TABLES } from "../lib/requiredSchema";

describe("checkRequiredPublicTables", () => {
  it("returns schemaOk when all tables exist", async () => {
    const pool = {
      query: vi.fn().mockResolvedValue({
        rows: REQUIRED_PUBLIC_TABLES.map((table_name) => ({ table_name })),
      }),
    } as unknown as Pool;
    const result = await checkRequiredPublicTables(pool);
    expect(result.schemaOk).toBe(true);
    expect(result.missingTables).toEqual([]);
    expect(result.presentTables.length).toBe(REQUIRED_PUBLIC_TABLES.length);
  });

  it("lists missing tables", async () => {
    const pool = {
      query: vi.fn().mockResolvedValue({ rows: [{ table_name: "users" }] }),
    } as unknown as Pool;
    const result = await checkRequiredPublicTables(pool);
    expect(result.schemaOk).toBe(false);
    expect(result.missingTables).toContain("contracts");
    expect(result.presentTables).toEqual(["users"]);
  });
});
