
import { OrderStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { OrderError } from "../orders/order.service";
import { publishTrackingEvent } from "../tracking/tracking.gateway";

const restaurantOrderInclude = {
  customer: {
    include: {
      user: {
        select: {
          id: true,
          name: true,
          phone: true
        }
      }
    }
  },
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

async function getRestaurantForUser(userId: string) {
  const restaurant = await prisma.restaurant.findUnique({
    where: { userId }
  });

  if (!restaurant) {
    throw new OrderError("Restaurant profile not found", 404);
  }

  return restaurant;
}

export async function getRestaurantOrders(
  userId: string,
  status?: OrderStatus
) {
  const restaurant = await getRestaurantForUser(userId);

  return prisma.order.findMany({
    where: {
      restaurantId: restaurant.id,
      ...(status ? { status } : {})
    },
    include: restaurantOrderInclude,
    orderBy: {
      createdAt: "desc"
    }
  });
}

export async function updateRestaurantOrderStatus(
  userId: string,
  orderId: string,
  nextStatus: OrderStatus
) {
  const restaurant = await getRestaurantForUser(userId);

  const updatedOrder = await prisma.$transaction(async tx => {
    const order = await tx.order.findFirst({
      where: {
        id: orderId,
        restaurantId: restaurant.id
      }
    });

    if (!order) {
      throw new OrderError("Order not found", 404);
    }

    const allowedTransitions: Record<string, OrderStatus[]> = {
      PLACED: [
        OrderStatus.ACCEPTED,
        OrderStatus.CANCELLED
      ],
      ACCEPTED: [
        OrderStatus.READY,
        OrderStatus.CANCELLED
      ]
    };

    const allowed = allowedTransitions[order.status] ?? [];

    if (!allowed.includes(nextStatus)) {
      throw new OrderError(
        `Cannot change order status from ${order.status} to ${nextStatus}`,
        409
      );
    }

    // Conditional update protects against simultaneous status changes.
    const updated = await tx.order.updateMany({
      where: {
        id: orderId,
        restaurantId: restaurant.id,
        status: order.status
      },
      data: {
        status: nextStatus
      }
    });

    if (updated.count !== 1) {
      throw new OrderError(
        "Order status was changed by another request. Please retry.",
        409
      );
    }

    await tx.orderStatusHistory.create({
      data: {
        orderId,
        status: nextStatus
      }
    });

    if (nextStatus === OrderStatus.READY) {
      await tx.outboxEvent.create({
        data: {
          eventType: "ORDER_READY",
          aggregateId: orderId,
          payload: {
            orderId,
            restaurantId: restaurant.id
          }
        }
      });
    }

    return tx.order.findUnique({
      where: { id: orderId },
      include: restaurantOrderInclude
    });
  });

  // Publish only after the database transaction commits.
  publishTrackingEvent(
    orderId,
    "order_status",
    {
      orderId,
      status: nextStatus,
      updatedAt: updatedOrder?.updatedAt
    }
  );

  return updatedOrder;
}
