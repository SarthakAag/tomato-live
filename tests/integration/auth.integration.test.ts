import request from "supertest";
import app from "../../src/app";
import { prisma } from "../../src/config/database";

describe("Authentication API integration tests", () => {
  const email = `integration_${Date.now()}@example.com`;
  const password = "TestPassword123";

  let token = "";

  afterAll(async () => {
    const user = await prisma.user.findUnique({
      where: { email }
    });

    if (user) {
      await prisma.customer.deleteMany({
        where: { userId: user.id }
      });

      await prisma.user.delete({
        where: { id: user.id }
      });
    }
  });

  test("POST /api/auth/register registers a customer", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Integration Test",
        email,
        password
      });

    expect(response.status).toBe(201);
    expect(response.body.user).toBeDefined();
    expect(response.body.user.email).toBe(email);
    expect(response.body.user.role).toBe("CUSTOMER");
    expect(response.body.token).toBeDefined();

    token = response.body.token;
  });

  test("POST /api/auth/register rejects duplicate email", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Duplicate Test",
        email,
        password
      });

    expect(response.status).toBe(409);
    expect(response.body.error).toBe("Email is already registered");
  });

  test("POST /api/auth/login logs in the customer", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .send({
        email,
        password
      });

    expect(response.status).toBe(200);
    expect(response.body.user.email).toBe(email);
    expect(response.body.token).toBeDefined();

    token = response.body.token;
  });

  test("POST /api/auth/login rejects incorrect password", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .send({
        email,
        password: "WrongPassword123"
      });

    expect(response.status).toBe(401);
  });

  test("GET /api/auth/me returns authenticated customer", async () => {
    const response = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.user).toBeDefined();
    expect(response.body.user.id).toBeDefined();
  });

  test("GET /api/auth/me rejects unauthenticated requests", async () => {
    const response = await request(app)
      .get("/api/auth/me");

    expect(response.status).toBe(401);
  });
});
