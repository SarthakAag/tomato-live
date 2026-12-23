import request from "supertest";
import app from "../../src/app";
import { prisma } from "../../src/config/database";

describe("Order API integration tests", () => {
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const customerEmail = `order_customer_${suffix}@example.com`;
  const otherCustomerEmail = `other_customer_${suffix}@example.com`;

  const password = "TestPassword123";

  let customerToken = "";
  let otherCustomerToken = "";

  let customerUserId = "";
  let otherCustomerUserId = "";
  let restaurantUserId = "";

  let restaurantId = "";
  let menuItemId = "";
  let createdOrderId = "";

  const idempotencyKey = `order_test_${suffix}`;

  const orderPayload = {
    deliveryLat: 13.0827,
    deliveryLng: 80.2707,
    items: [] as { menuItemId: string; quantity: number }[]
  };

  beforeAll(async () => {
    // Register first customer.
    const customerResponse = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Order Test Customer",
        email: customerEmail,
        password
      });

    expect(customerResponse.status).toBe(201);

    customerToken = customerResponse.body.token;
    customerUserId = customerResponse.body.user.id;

    // Register another customer for ownership tests.
    const otherCustomerResponse = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Other Test Customer",
        email: otherCustomerEmail,
        password
      });

    expect(otherCustomerResponse.status).toBe(201);

    otherCustomerToken = otherCustomerResponse.body.token;
    otherCustomerUserId = otherCustomerResponse.body.user.id;

    // Create a restaurant and its user.
    const restaurant = await prisma.restaurant.create({
      data: {
        name: `Integration Restaurant ${suffix}`,
        lat: 13.0827,
        lng: 80.2707,
        user: {
          create: {
            name: "Order Test Restaurant",
            email: `restaurant_${suffix}@example.com`,
            passwordHash: "integration-test-only",
            role: "RESTAURANT"
          }
        }
      },
      include: {
        user: true
      }
    });

    restaurantId = restaurant.id;
    restaurantUserId = restaurant.userId;

    // Create an available menu item.
    const menuItem = await prisma.menuItem.create({
      data: {
        restaurantId,
        name: `Integration Test Pizza ${suffix}`,
        description: "Test menu item",
        price: 200,
        isAvailable: true
      }
    });

    menuItemId = menuItem.id;

    orderPayload.items = [
      {
        menuItemId,
        quantity: 2
      }
    ];
  });

  afterAll(async () => {
    const userIds = [
      customerUserId,
      otherCustomerUserId
    ].filter(Boolean);

    if (userIds.length > 0) {
      const orders = await prisma.order.findMany({
        where: {
          customer: {
            userId: {
              in: userIds
            }
          }
        },
        select: {
          id: true
        }
      });

      const orderIds = orders.map(order => order.id);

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

      await prisma.idempotencyKey.deleteMany({
        where: {
          userId: { in: userIds }
        }
      });

      await prisma.customer.deleteMany({
        where: {
          userId: { in: userIds }
        }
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

    const allUserIds = [
      ...userIds,
      restaurantUserId
    ].filter(Boolean);

    if (allUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: {
          id: { in: allUserIds }
        }
      });
    }
  });

  test("rejects order creation without an idempotency key", async () => {
    const response = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${customerToken}`)
      .send(orderPayload);

    expect(response.status).toBe(400);

    expect(response.body.error).toBe(
      "A valid Idempotency-Key header is required"
    );
  });

  test("creates an order successfully", async () => {
    const response = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${customerToken}`)
      .set("Idempotency-Key", idempotencyKey)
      .send(orderPayload);

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.replayed).toBe(false);

    expect(response.body.order).toBeDefined();

    createdOrderId = response.body.order.id;

    expect(createdOrderId).toBeDefined();
    expect(response.body.order.status).toBe("PLACED");
    expect(response.body.order.items).toHaveLength(1);
    expect(response.body.order.payment.status).toBe("PENDING");
  });

  test("returns the existing order for a repeated request", async () => {
    const response = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${customerToken}`)
      .set("Idempotency-Key", idempotencyKey)
      .send(orderPayload);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.replayed).toBe(true);

    expect(response.body.order.id).toBe(createdOrderId);
  });

  test("rejects reuse of the same key with a different request", async () => {
    const modifiedPayload = {
      ...orderPayload,
      deliveryLat: 13.0900
    };

    const response = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${customerToken}`)
      .set("Idempotency-Key", idempotencyKey)
      .send(modifiedPayload);

    expect(response.status).toBe(409);

    expect(response.body.error).toBe(
      "Idempotency key was already used with a different request"
    );
  });

  test("allows the owner to retrieve their order", async () => {
    const response = await request(app)
      .get(`/api/orders/${createdOrderId}`)
      .set("Authorization", `Bearer ${customerToken}`);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);

    expect(response.body.order.id).toBe(createdOrderId);
  });

  test("prevents another customer from retrieving the order", async () => {
    const response = await request(app)
      .get(`/api/orders/${createdOrderId}`)
      .set("Authorization", `Bearer ${otherCustomerToken}`);

    expect(response.status).toBe(404);
  });

  test("persists order, payment, history and outbox event", async () => {
    const order = await prisma.order.findUnique({
      where: {
        id: createdOrderId
      },
      include: {
        items: true,
        payment: true
      }
    });

    expect(order).not.toBeNull();

    expect(order?.status).toBe("PLACED");
    expect(order?.items).toHaveLength(1);

    expect(Number(order?.total)).toBe(400);

    expect(order?.payment?.status).toBe("PENDING");
    expect(Number(order?.payment?.amount)).toBe(400);

    const history = await prisma.orderStatusHistory.findMany({
      where: {
        orderId: createdOrderId
      }
    });

    expect(history).toHaveLength(1);
    expect(history[0].status).toBe("PLACED");

    const outbox = await prisma.outboxEvent.findMany({
      where: {
        aggregateId: createdOrderId,
        eventType: "ORDER_CREATED"
      }
    });

    expect(outbox).toHaveLength(1);
  });
});
