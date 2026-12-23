
import request from "supertest";
import app from "../../src/app";
import { prisma } from "../../src/config/database";
import { redis } from "../../src/config/redis";

describe("Health endpoints", () => {
  describe("GET /health", () => {
    it("should return 200 when API is running", async () => {
      const response = await request(app).get("/health");

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        status: "success",
        message: "Tomato Live API is running"
      });
    });
  });

  describe("GET /ready", () => {
    it("should return 200 when database and Redis are available", async () => {
      const response = await request(app).get("/ready");

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        status: "success",
        message: "Tomato Live API is ready",
        checks: {
          database: "available",
          redis: "available"
        }
      });
    });

    it("should return 503 when database is unavailable", async () => {
      const querySpy = jest
        .spyOn(prisma, "$queryRaw")
        .mockRejectedValueOnce(new Error("Database unavailable"));

      const response = await request(app).get("/ready");

      expect(response.status).toBe(503);
      expect(response.body.checks.database).toBe("unavailable");
      expect(response.body.checks.redis).toBe("available");

      querySpy.mockRestore();
    });

    it("should return 503 when Redis is unavailable", async () => {
      const redisSpy = jest
        .spyOn(redis, "ping")
        .mockRejectedValueOnce(new Error("Redis unavailable"));

      const response = await request(app).get("/ready");

      expect(response.status).toBe(503);
      expect(response.body.checks.database).toBe("available");
      expect(response.body.checks.redis).toBe("unavailable");

      redisSpy.mockRestore();
    });
  });
});
