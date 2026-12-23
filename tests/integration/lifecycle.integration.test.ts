import request from "supertest";
import jwt from "jsonwebtoken";

import app from "../../src/app";
import { prisma } from "../../src/config/database";

describe("Restaurant and rider lifecycle integration tests", () => {
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const password = "TestPassword123";

  let customerToken = "";
  let restaurantToken = "";
  let riderToken = "";

  let customerUserId = "";
  let restaurantUserId = "";
  let riderUserId = "";

  let restaurantId = "";
  let riderId = "";
  let menuItemId = "";
  let orderId = "";
  let offerId = "";

  const idempotencyKey = `lifecycle_test_${suffix}`;

  beforeAll(async () => {
    // Register customer using the actual authentication API.
    const customerResponse = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Lifecycle Test Customer",
        email: `lifecycle_customer_${suffix}@example.com`,
        password
      });

    expect(customerResponse.status).toBe(201);

    customerToken = customerResponse.body.token;
    customerUserId = customerResponse.body.user.id;

    // Create restaurant and its associated user.
    const restaurant = await prisma.restaurant.create({
      data: {
        name: `Lifecycle Restaurant ${suffix}`,
        lat: 13.0827,
        lng: 80.2707,
        user: {
          create: {
            name: "Lifecycle Test Restaurant",
            email: `lifecycle_restaurant_${suffix}@example.com`,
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
        name: `Lifecycle Test Pizza ${suffix}`,
        description: "Lifecycle integration test item",
        price: 200,
        isAvailable: true
      }
    });

    menuItemId = menuItem.id;

    // Create an available rider and associated user.
    const rider = await prisma.rider.create({
      data: {
        status: "AVAILABLE",
        lat: 13.0827,
        lng: 80.2707,
        capacity: 2,
        user: {
          create: {
            name: "Lifecycle Test Rider",
            email: `lifecycle_rider_${suffix}@example.com`,
            passwordHash: "integration-test-only",
            role: "RIDER"
          }
        }
      },
      include: {
        user: true
      }
    });

    riderId = rider.id;
    riderUserId = rider.userId;

    // Generate tokens using the same JWT secret as the application.
    const secret = process.env.JWT_SECRET;

    if (!secret) {
      throw new Error("JWT_SECRET is not configured for integration tests");
    }

    restaurantToken = jwt.sign(
      { role: "RESTAURANT" },
      secret,
      {
        subject: restaurantUserId,
        expiresIn: 86400
      }
    );

    riderToken = jwt.sign(
      { role: "RIDER" },
      secret,
      {
        subject: riderUserId,
        expiresIn: 86400
      }
    );
  });

  afterAll(async () => {
    // Remove all records associated with the test order.
    if (orderId) {
      await prisma.assignment.deleteMany({
        where: { orderId }
      });

      await prisma.riderOffer.deleteMany({
        where: { orderId }
      });

      await prisma.orderStatusHistory.deleteMany({
        where: { orderId }
      });

      await prisma.orderItem.deleteMany({
        where: { orderId }
      });

      await prisma.payment.deleteMany({
        where: { orderId }
      });

      await prisma.outboxEvent.deleteMany({
        where: { aggregateId: orderId }
      });

      await prisma.order.deleteMany({
        where: { id: orderId }
      });
    }

    if (customerUserId) {
      await prisma.idempotencyKey.deleteMany({
        where: { userId: customerUserId }
      });

      await prisma.customer.deleteMany({
        where: { userId: customerUserId }
      });
    }

    if (menuItemId) {
      await prisma.menuItem.deleteMany({
        where: { id: menuItemId }
      });
    }

    if (riderId) {
      await prisma.riderOffer.deleteMany({
        where: { riderId }
      });

      await prisma.assignment.deleteMany({
        where: { riderId }
      });

      await prisma.rider.deleteMany({
        where: { id: riderId }
      });
    }

    if (restaurantId) {
      await prisma.restaurant.deleteMany({
        where: { id: restaurantId }
      });
    }

    const userIds = [
      customerUserId,
      restaurantUserId,
      riderUserId
    ].filter(Boolean);

    if (userIds.length > 0) {
      await prisma.user.deleteMany({
        where: {
          id: { in: userIds }
        }
      });
    }
  });

  test(
    "completes the restaurant-to-rider order lifecycle",
    async () => {
      // STEP 1: Customer creates an order.
      const createResponse = await request(app)
        .post("/api/orders")
        .set("Authorization", `Bearer ${customerToken}`)
        .set("Idempotency-Key", idempotencyKey)
        .send({
          deliveryLat: 13.0900,
          deliveryLng: 80.2800,
          items: [
            {
              menuItemId,
              quantity: 2
            }
          ]
        });

      expect(createResponse.status).toBe(201);
      expect(createResponse.body.success).toBe(true);

      orderId = createResponse.body.order.id;

      expect(createResponse.body.order.status).toBe("PLACED");
      expect(createResponse.body.order.payment.status).toBe("PENDING");

      // STEP 2: Restaurant can see its incoming order.
      const restaurantOrdersResponse = await request(app)
        .get("/api/restaurants/orders")
        .set("Authorization", `Bearer ${restaurantToken}`);

      expect(restaurantOrdersResponse.status).toBe(200);

      // STEP 3: Restaurant cannot jump directly from PLACED to READY.
      const invalidTransitionResponse = await request(app)
        .post(`/api/restaurants/orders/${orderId}/status`)
        .set("Authorization", `Bearer ${restaurantToken}`)
        .send({
          status: "READY"
        });

      expect(invalidTransitionResponse.status).toBe(409);

      // STEP 4: Restaurant accepts the order.
      const acceptResponse = await request(app)
        .post(`/api/restaurants/orders/${orderId}/status`)
        .set("Authorization", `Bearer ${restaurantToken}`)
        .send({
          status: "ACCEPTED"
        });

      expect(acceptResponse.status).toBe(200);

      const acceptedOrder = await prisma.order.findUnique({
        where: { id: orderId }
      });

      expect(acceptedOrder?.status).toBe("ACCEPTED");

      // STEP 5: Restaurant marks the order READY.
      const readyResponse = await request(app)
        .post(`/api/restaurants/orders/${orderId}/status`)
        .set("Authorization", `Bearer ${restaurantToken}`)
        .send({
          status: "READY"
        });

      expect(readyResponse.status).toBe(200);

      const readyOrder = await prisma.order.findUnique({
        where: { id: orderId }
      });

      expect(readyOrder?.status).toBe("READY");

      // STEP 6: Simulate successful payment.
      // Payment webhook behavior is tested separately.
      await prisma.payment.update({
        where: { orderId },
        data: {
          status: "SUCCEEDED"
        }
      });

      const payment = await prisma.payment.findUnique({
        where: { orderId }
      });

      expect(payment?.status).toBe("SUCCEEDED");

      // STEP 7: Create a pending offer for the available rider.
      const offer = await prisma.riderOffer.create({
        data: {
          orderId,
          riderId,
          status: "PENDING",
          expiresAt: new Date(Date.now() + 120_000)
        }
      });

      offerId = offer.id;

      // STEP 8: Rider retrieves pending offers.
      const offersResponse = await request(app)
        .get(`/api/riders/${riderId}/offers`)
        .set("Authorization", `Bearer ${riderToken}`);

      expect(offersResponse.status).toBe(200);
      expect(offersResponse.body.offers).toHaveLength(1);
      expect(offersResponse.body.offers[0].offer_id).toBe(offerId);

      // STEP 9: Rider accepts the offer.
      const acceptOfferResponse = await request(app)
        .post(`/api/riders/${riderId}/offers/${offerId}/accept`)
        .set("Authorization", `Bearer ${riderToken}`);

      expect(acceptOfferResponse.status).toBe(200);
      expect(acceptOfferResponse.body.success).toBe(true);

      const acceptedOffer = await prisma.riderOffer.findUnique({
        where: { id: offerId }
      });

      expect(acceptedOffer?.status).toBe("ACCEPTED");

      const assignment = await prisma.assignment.findFirst({
        where: {
          orderId,
          riderId,
          active: true
        }
      });

      expect(assignment).not.toBeNull();

      const assignedRider = await prisma.rider.findUnique({
        where: { id: riderId }
      });

      expect(assignedRider?.status).toBe("AVAILABLE");

      // STEP 10: A rider cannot update an order using another rider ID.
      const wrongRiderResponse = await request(app)
        .post(`/api/riders/00000000-0000-0000-0000-000000000001/orders/${orderId}/status`)
        .set("Authorization", `Bearer ${riderToken}`)
        .send({
          status: "PICKED_UP"
        });

      expect(wrongRiderResponse.status).toBe(403);

      // STEP 11: Rider picks up the order.
      const pickupResponse = await request(app)
        .post(`/api/riders/${riderId}/orders/${orderId}/status`)
        .set("Authorization", `Bearer ${riderToken}`)
        .send({
          status: "PICKED_UP"
        });

      expect(pickupResponse.status).toBe(200);

      const pickedUpOrder = await prisma.order.findUnique({
        where: { id: orderId }
      });

      expect(pickedUpOrder?.status).toBe("PICKED_UP");

      // STEP 12: Rider delivers the order.
      const deliveryResponse = await request(app)
        .post(`/api/riders/${riderId}/orders/${orderId}/status`)
        .set("Authorization", `Bearer ${riderToken}`)
        .send({
          status: "DELIVERED"
        });

      expect(deliveryResponse.status).toBe(200);

      // STEP 13: Verify final database state.
      const deliveredOrder = await prisma.order.findUnique({
        where: { id: orderId }
      });

      expect(deliveredOrder?.status).toBe("DELIVERED");

      const finalAssignment = await prisma.assignment.findFirst({
        where: {
          orderId,
          riderId
        }
      });

      expect(finalAssignment?.active).toBe(false);

      const finalRider = await prisma.rider.findUnique({
        where: { id: riderId }
      });

      expect(finalRider?.status).toBe("AVAILABLE");

      // STEP 14: Verify complete order status history.
      const history = await prisma.orderStatusHistory.findMany({
        where: { orderId },
        orderBy: { createdAt: "asc" }
      });

      expect(history.map(entry => entry.status)).toEqual([
        "PLACED",
        "ACCEPTED",
        "READY",
        "PICKED_UP",
        "DELIVERED"
      ]);

      // STEP 15: Verify the READY outbox event.
      const readyOutbox = await prisma.outboxEvent.findFirst({
        where: {
          aggregateId: orderId,
          eventType: "ORDER_READY"
        }
      });

      expect(readyOutbox).not.toBeNull();
    },
    30000
  );
});
