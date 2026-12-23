
import request from "supertest";
import { createHmac } from "crypto";
import app from "../../src/app";
import { prisma } from "../../src/config/database";

describe("Payment webhook integration tests", () => {
  const suffix = `${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;

  const webhookSecret =
    "tomato_live_test_webhook_secret_2026";

  const customerEmail = `payment_customer_${suffix}@example.com`;
  const password = "TestPassword123";

  let customerToken = "";
  let customerUserId = "";
  let restaurantId = "";
  let restaurantUserId = "";
  let menuItemId = "";

  let successfulOrderId = "";
  let mismatchOrderId = "";

  const successfulEventId = `evt_success_${suffix}`;
  const mismatchEventId = `evt_mismatch_${suffix}`;

  function createSignature(rawBody: string): string {
    const timestamp = Math.floor(Date.now() / 1000);

    const signature = createHmac("sha256", webhookSecret)
      .update(`${timestamp}.${rawBody}`)
      .digest("hex");

    return `t=${timestamp},v1=${signature}`;
  }

  async function createTestOrder(): Promise<string> {
    const response = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${customerToken}`)
      .set("Idempotency-Key", `payment_order_${suffix}_${Math.random()}`)
      .send({
        deliveryLat: 13.0827,
        deliveryLng: 80.2707,
        items: [
          {
            menuItemId,
            quantity: 2
          }
        ]
      });

    expect(response.status).toBe(201);

    return response.body.order.id;
  }

  function createPayload(
    eventId: string,
    orderId: string,
    amount: number
  ): string {
    return JSON.stringify({
      id: eventId,
      type: "payment.succeeded",
      data: {
        order_id: orderId,
        amount
      }
    });
  }

  async function sendWebhook(
    rawBody: string,
    signature?: string
  ) {
    const req = request(app)
      .post("/api/payments/webhook")
      .set("Content-Type", "application/json");

    if (signature) {
      req.set("X-Signature", signature);
    }

    return req.send(rawBody);
  }

  beforeAll(async () => {
    process.env.WEBHOOK_SECRET = webhookSecret;

    const customerResponse = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Payment Test Customer",
        email: customerEmail,
        password
      });

    expect(customerResponse.status).toBe(201);

    customerToken = customerResponse.body.token;
    customerUserId = customerResponse.body.user.id;

    const restaurant = await prisma.restaurant.create({
      data: {
        name: `Payment Test Restaurant ${suffix}`,
        lat: 13.0827,
        lng: 80.2707,
        user: {
          create: {
            name: "Payment Test Restaurant User",
            email: `payment_restaurant_${suffix}@example.com`,
            passwordHash: "integration-test-only",
            role: "RESTAURANT"
          }
        }
      }
    });

    restaurantId = restaurant.id;
    restaurantUserId = restaurant.userId;

    const menuItem = await prisma.menuItem.create({
      data: {
        restaurantId,
        name: `Payment Test Item ${suffix}`,
        description: "Payment integration test item",
        price: 200,
        isAvailable: true
      }
    });

    menuItemId = menuItem.id;

    successfulOrderId = await createTestOrder();
    mismatchOrderId = await createTestOrder();
  });

  afterAll(async () => {
    const orderIds = [
      successfulOrderId,
      mismatchOrderId
    ].filter(Boolean);

    if (orderIds.length > 0) {
      await prisma.assignment.deleteMany({
        where: { orderId: { in: orderIds } }
      });

      await prisma.riderOffer.deleteMany({
        where: { orderId: { in: orderIds } }
      });

      await prisma.orderStatusHistory.deleteMany({
        where: { orderId: { in: orderIds } }
      });

      await prisma.orderItem.deleteMany({
        where: { orderId: { in: orderIds } }
      });

      await prisma.payment.deleteMany({
        where: { orderId: { in: orderIds } }
      });

      await prisma.outboxEvent.deleteMany({
        where: { aggregateId: { in: orderIds } }
      });

      await prisma.order.deleteMany({
        where: { id: { in: orderIds } }
      });
    }

    await prisma.webhookEvent.deleteMany({
      where: {
        eventId: {
          in: [successfulEventId, mismatchEventId]
        }
      }
    });

    if (customerUserId) {
      await prisma.customer.deleteMany({
        where: { userId: customerUserId }
      });
    }

    if (menuItemId) {
      await prisma.menuItem.deleteMany({
        where: { id: menuItemId }
      });
    }

    if (restaurantId) {
      await prisma.restaurant.deleteMany({
        where: { id: restaurantId }
      });
    }

    const userIds = [
      customerUserId,
      restaurantUserId
    ].filter(Boolean);

    if (userIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: userIds } }
      });
    }
  });

  test("rejects a webhook without a signature", async () => {
    const rawBody = createPayload(
      `evt_missing_${suffix}`,
      successfulOrderId,
      400
    );

    const response = await sendWebhook(rawBody);

    expect(response.status).toBe(400);
    expect(response.body.error).toBe(
      "Missing signature or invalid request body"
    );
  });

  test("rejects an invalid webhook signature", async () => {
    const rawBody = createPayload(
      `evt_invalid_${suffix}`,
      successfulOrderId,
      400
    );

    const response = await sendWebhook(
      rawBody,
      `t=${Math.floor(Date.now() / 1000)},v1=${"0".repeat(64)}`
    );

    expect(response.status).toBe(401);
    expect(response.body.error).toBe(
      "Invalid or expired webhook signature"
    );
  });

  test("rejects a payment amount that does not match the order", async () => {
    const rawBody = createPayload(
      mismatchEventId,
      mismatchOrderId,
      999
    );

    const response = await sendWebhook(
      rawBody,
      createSignature(rawBody)
    );

    expect(response.status).toBe(400);
    expect(response.body.error).toBe(
      "Payment amount does not match order amount"
    );

    const payment = await prisma.payment.findUnique({
      where: { orderId: mismatchOrderId }
    });

    expect(payment?.status).toBe("PENDING");

    // The failed transaction must not leave a webhook event behind.
    const event = await prisma.webhookEvent.findUnique({
      where: { eventId: mismatchEventId }
    });

    expect(event).toBeNull();
  });

  test("confirms payment and creates one outbox event", async () => {
    const rawBody = createPayload(
      successfulEventId,
      successfulOrderId,
      400
    );

    const response = await sendWebhook(
      rawBody,
      createSignature(rawBody)
    );

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.alreadyPaid).toBe(false);

    const payment = await prisma.payment.findUnique({
      where: { orderId: successfulOrderId }
    });

    expect(payment?.status).toBe("SUCCEEDED");

    const event = await prisma.webhookEvent.findUnique({
      where: { eventId: successfulEventId }
    });

    expect(event?.processed).toBe(true);

    const outboxEvents = await prisma.outboxEvent.findMany({
      where: {
        aggregateId: successfulOrderId,
        eventType: "PAYMENT_SUCCEEDED"
      }
    });

    expect(outboxEvents).toHaveLength(1);
  });

  test("does not process the same webhook event twice", async () => {
    const rawBody = createPayload(
      successfulEventId,
      successfulOrderId,
      400
    );

    const response = await sendWebhook(
      rawBody,
      createSignature(rawBody)
    );

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.duplicate).toBe(true);

    const outboxEvents = await prisma.outboxEvent.findMany({
      where: {
        aggregateId: successfulOrderId,
        eventType: "PAYMENT_SUCCEEDED"
      }
    });

    expect(outboxEvents).toHaveLength(1);
  });
});
