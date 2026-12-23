
import { createHash } from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import type { CreateOrderInput } from "./order.schema";

export class OrderError extends Error {
  constructor(
    message: string,
    public statusCode: number
  ) {
    super(message);
    this.name = "OrderError";
  }
}

const orderInclude = {
  items: {
    include: {
      menuItem: {
        select: {
          id: true,
          name: true
        }
      }
    }
  },
  payment: true
} satisfies Prisma.OrderInclude;

function hashRequest(input: CreateOrderInput) {
  return createHash("sha256")
    .update(JSON.stringify(input))
    .digest("hex");
}

function extractOrderId(response: Prisma.JsonValue | null) {
  if (
    response &&
    typeof response === "object" &&
    !Array.isArray(response) &&
    "orderId" in response &&
    typeof response.orderId === "string"
  ) {
    return response.orderId;
  }

  return null;
}

async function findExistingOrder(
  userId: string,
  key: string,
  requestHash: string
) {
  const record = await prisma.idempotencyKey.findUnique({
    where: {
      userId_key: {
        userId,
        key
      }
    }
  });

  if (!record) return null;

  if (record.requestHash !== requestHash) {
    throw new OrderError(
      "Idempotency key was already used with a different request",
      409
    );
  }

  const orderId = extractOrderId(record.response);

  if (!orderId) {
    throw new OrderError(
      "Order request is still being processed",
      409
    );
  }

  const order = await prisma.order.findFirst({
    where: {
      id: orderId,
      customer: { userId }
    },
    include: orderInclude
  });

  if (!order) {
    throw new OrderError("Order not found", 404);
  }

  return { order, replayed: true };
}

export async function createOrder(
  userId: string,
  idempotencyKey: string,
  input: CreateOrderInput
) {
  const requestHash = hashRequest(input);

  const existing = await findExistingOrder(
    userId,
    idempotencyKey,
    requestHash
  );

  if (existing) return existing;

  try {
    return await prisma.$transaction(async tx => {
      // Claim the idempotency key inside this transaction.
      await tx.idempotencyKey.create({
        data: {
          userId,
          key: idempotencyKey,
          requestHash
        }
      });

      const customer = await tx.customer.findUnique({
        where: { userId }
      });

      if (!customer) {
        throw new OrderError(
          "Customer profile not found",
          404
        );
      }

      const requestedIds = input.items.map(
        item => item.menuItemId
      );

      const menuItems = await tx.menuItem.findMany({
        where: {
          id: { in: requestedIds },
          isAvailable: true
        }
      });

      if (menuItems.length !== requestedIds.length) {
        throw new OrderError(
          "One or more menu items are unavailable or invalid",
          400
        );
      }

      const restaurantIds = new Set(
        menuItems.map(item => item.restaurantId)
      );

      if (restaurantIds.size !== 1) {
        throw new OrderError(
          "All items must belong to the same restaurant",
          400
        );
      }

      const restaurantId = menuItems[0].restaurantId;

      const restaurant = await tx.restaurant.findUnique({
        where: { id: restaurantId }
      });

      if (!restaurant) {
        throw new OrderError("Restaurant not found", 404);
      }

      const menuMap = new Map(
        menuItems.map(item => [item.id, item])
      );

      let total = new Prisma.Decimal(0);

      const orderItems = input.items.map(requestItem => {
        const menuItem = menuMap.get(requestItem.menuItemId)!;

        const subtotal = menuItem.price.mul(
          requestItem.quantity
        );

        total = total.add(subtotal);

        return {
          menuItemId: menuItem.id,
          quantity: requestItem.quantity,
          unitPrice: menuItem.price,
          subtotal
        };
      });

      const order = await tx.order.create({
        data: {
          customerId: customer.id,
          restaurantId,
          status: "PLACED",
          total,
          deliveryLat: input.deliveryLat,
          deliveryLng: input.deliveryLng,

          items: {
            create: orderItems
          },

          payment: {
            create: {
              amount: total,
              status: "PENDING"
            }
          }
        },
        include: orderInclude
      });

      await tx.orderStatusHistory.create({
        data: {
          orderId: order.id,
          status: "PLACED"
        }
      });

      // Record an event, but do not dispatch the order yet.
      await tx.outboxEvent.create({
        data: {
          eventType: "ORDER_CREATED",
          aggregateId: order.id,
          payload: {
            orderId: order.id,
            paymentStatus: "PENDING"
          }
        }
      });

      await tx.idempotencyKey.update({
        where: {
          userId_key: {
            userId,
            key: idempotencyKey
          }
        },
        data: {
          response: {
            orderId: order.id
          }
        }
      });

      return {
        order,
        replayed: false
      };
    }, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable
    });
  } catch (error) {
    // A concurrent request may have claimed the same key.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const duplicate = await findExistingOrder(
        userId,
        idempotencyKey,
        requestHash
      );

      if (duplicate) return duplicate;
    }

    throw error;
  }
}

export async function getCustomerOrder(
  userId: string,
  orderId: string
) {
  const order = await prisma.order.findFirst({
    where: {
      id: orderId,
      customer: {
        userId
      }
    },
    include: orderInclude
  });

  if (!order) {
    throw new OrderError("Order not found", 404);
  }

  return order;
}
