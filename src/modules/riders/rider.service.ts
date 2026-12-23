
import {
  OrderStatus,
  Prisma,
  RiderStatus
} from "@prisma/client";

import { prisma } from "../../config/database";
import { redis } from "../../config/redis";
import { OrderError } from "../orders/order.service";
import { publishTrackingEvent } from "../tracking/tracking.gateway";
import { calculateEta } from "../tracking/eta.service";

const RIDER_GEO_KEY = "riders:geo";
const HEARTBEAT_TTL_SECONDS = 60;

export async function updateRiderLocation(
  userId: string,
  lat: number,
  lng: number
) {
  const rider = await prisma.rider.findUnique({
    where: { userId },
    select: { id: true }
  });

  if (!rider) {
    throw new OrderError("Rider profile not found", 404);
  }

  await prisma.rider.update({
    where: { id: rider.id },
    data: { lat, lng }
  });

  await redis.geoadd(
    RIDER_GEO_KEY,
    lng,
    lat,
    rider.id
  );

  await redis.set(
    `rider:last_seen:${rider.id}`,
    Date.now().toString(),
    "EX",
    HEARTBEAT_TTL_SECONDS
  );

  const activeAssignments = await prisma.assignment.findMany({
    where: {
      riderId: rider.id,
      active: true
    },
    select: {
      orderId: true,
      order: {
        select: {
          deliveryLat: true,
          deliveryLng: true
        }
      }
    }
  });

  const updatedAt = new Date().toISOString();

  for (const assignment of activeAssignments) {
    const eta = calculateEta(
      lat,
      lng,
      assignment.order.deliveryLat,
      assignment.order.deliveryLng
    );

    publishTrackingEvent(
      assignment.orderId,
      "rider_location",
      {
        orderId: assignment.orderId,
        riderId: rider.id,
        location: { lat, lng },
        ...eta,
        updatedAt
      }
    );
  }

  return {
    riderId: rider.id,
    lat,
    lng,
    heartbeatExpiresIn: HEARTBEAT_TTL_SECONDS
  };
}

export async function updateAssignedOrderStatus(
  userId: string,
  riderId: string,
  orderId: string,
  nextStatus: OrderStatus
) {
  if (
    nextStatus !== OrderStatus.PICKED_UP &&
    nextStatus !== OrderStatus.DELIVERED
  ) {
    throw new OrderError(
      "Riders can only update status to PICKED_UP or DELIVERED",
      400
    );
  }

  const result = await prisma.$transaction(
    async (tx) => {
      const rider = await tx.rider.findUnique({
        where: { userId },
        select: { id: true }
      });

      if (!rider) {
        throw new OrderError("Rider profile not found", 404);
      }

      if (rider.id !== riderId) {
        throw new OrderError(
          "You cannot update orders for another rider",
          403
        );
      }

      const assignment = await tx.assignment.findFirst({
        where: {
          orderId,
          riderId: rider.id,
          active: true
        },
        select: {
          id: true
        }
      });

      if (!assignment) {
        throw new OrderError(
          "No active assignment found for this order",
          403
        );
      }

      const order = await tx.order.findUnique({
        where: { id: orderId },
        select: {
          id: true,
          status: true
        }
      });

      if (!order) {
        throw new OrderError("Order not found", 404);
      }

      const validTransition =
        (
          order.status === OrderStatus.READY &&
          nextStatus === OrderStatus.PICKED_UP
        ) ||
        (
          order.status === OrderStatus.PICKED_UP &&
          nextStatus === OrderStatus.DELIVERED
        );

      if (!validTransition) {
        throw new OrderError(
          `Invalid order transition: ${order.status} to ${nextStatus}`,
          409
        );
      }

      const updated = await tx.order.updateMany({
        where: {
          id: orderId,
          status: order.status
        },
        data: {
          status: nextStatus
        }
      });

      if (updated.count !== 1) {
        throw new OrderError(
          "Order status changed concurrently. Please retry.",
          409
        );
      }

      await tx.orderStatusHistory.create({
        data: {
          orderId,
          status: nextStatus
        }
      });

      if (nextStatus === OrderStatus.DELIVERED) {
        await tx.assignment.update({
          where: {
            id: assignment.id
          },
          data: {
            active: false
          }
        });

        const remainingAssignments = await tx.assignment.count({
          where: {
            riderId: rider.id,
            active: true
          }
        });

        await tx.rider.update({
          where: {
            id: rider.id
          },
          data: {
            status:
              remainingAssignments > 0
                ? RiderStatus.BUSY
                : RiderStatus.AVAILABLE
          }
        });
      }

      return {
        orderId,
        riderId: rider.id,
        previousStatus: order.status,
        status: nextStatus
      };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable
    }
  );

  publishTrackingEvent(orderId, "order_status", {
    ...result,
    updatedAt: new Date().toISOString()
  });

  return result;
}
