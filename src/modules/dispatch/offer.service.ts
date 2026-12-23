
import {
  OfferStatus,
  OrderStatus,
  PaymentStatus,
  RiderStatus,
  Prisma
} from "@prisma/client";

import { prisma } from "../../config/database";
import { OrderError } from "../orders/order.service";
import { enqueueDispatch } from "./dispatch.queue";

// =====================================================
// GET PENDING RIDER OFFERS
// =====================================================

export async function getPendingRiderOffers(
  userId: string,
  riderId: string
) {
  const rider = await prisma.rider.findUnique({
    where: { userId },
    select: { id: true }
  });

  if (!rider || rider.id !== riderId) {
    throw new OrderError("Rider not found or access denied", 403);
  }

  const offers = await prisma.riderOffer.findMany({
    where: {
      riderId,
      status: OfferStatus.PENDING,
      expiresAt: { gt: new Date() }
    },
    include: {
      order: {
        select: {
          id: true,
          status: true,
          total: true,
          deliveryLat: true,
          deliveryLng: true,
          restaurant: {
            select: {
              name: true,
              lat: true,
              lng: true
            }
          }
        }
      }
    },
    orderBy: {
      createdAt: "desc"
    }
  });

  return {
    offers: offers.map((offer) => ({
      offer_id: offer.id,
      order_id: offer.orderId,
      expires_at: offer.expiresAt,
      order: offer.order
    }))
  };
}

// =====================================================
// ACCEPT RIDER OFFER
// =====================================================

export async function acceptRiderOffer(
  userId: string,
  riderId: string,
  offerId: string
) {
  try {
    // Initial lookup to obtain the order ID.
    const initialOffer = await prisma.riderOffer.findUnique({
      where: { id: offerId },
      select: {
        orderId: true,
        riderId: true
      }
    });

    if (!initialOffer || initialOffer.riderId !== riderId) {
      throw new OrderError("Offer not found", 404);
    }

    return await prisma.$transaction(
      async (tx) => {
        // Lock order first to serialize competing acceptances.
        const lockedOrders = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "Order"
          WHERE "id" = ${initialOffer.orderId}::uuid
          FOR UPDATE
        `;

        if (lockedOrders.length === 0) {
          throw new OrderError("Order not found", 404);
        }

        // Lock rider to serialize capacity checks.
        const lockedRiders = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "Rider"
          WHERE "id" = ${riderId}::uuid
            AND "userId" = ${userId}::uuid
          FOR UPDATE
        `;

        if (lockedRiders.length === 0) {
          throw new OrderError(
            "Rider not found or access denied",
            403
          );
        }

        const offer = await tx.riderOffer.findUnique({
          where: { id: offerId }
        });

        if (
          !offer ||
          offer.riderId !== riderId ||
          offer.orderId !== initialOffer.orderId
        ) {
          throw new OrderError("Offer not found", 404);
        }

        if (offer.status !== OfferStatus.PENDING) {
          throw new OrderError(
            "This offer is no longer pending",
            409
          );
        }

        if (offer.expiresAt <= new Date()) {
          // Do not update and then throw: that would roll back the update.
          throw new OrderError("This offer has expired", 409);
        }

        // Verify the order is still eligible.
        const order = await tx.order.findUnique({
          where: { id: offer.orderId },
          include: {
            payment: true
          }
        });

        if (
          !order ||
          order.status !== OrderStatus.READY ||
          order.payment?.status !== PaymentStatus.SUCCEEDED
        ) {
          throw new OrderError(
            "Order is not eligible for rider assignment",
            409
          );
        }

        // Check whether another rider already received this order.
        const existingAssignment = await tx.assignment.findFirst({
          where: {
            orderId: offer.orderId,
            active: true
          }
        });

        if (existingAssignment) {
          throw new OrderError(
            "Order has already been assigned",
            409
          );
        }

        const rider = await tx.rider.findUnique({
          where: { id: riderId }
        });

        if (!rider || rider.status === RiderStatus.OFFLINE) {
          throw new OrderError(
            "Rider is not available",
            409
          );
        }

        // Enforce rider capacity while holding the rider row lock.
        const activeAssignmentCount = await tx.assignment.count({
          where: {
            riderId,
            active: true
          }
        });

        if (activeAssignmentCount >= rider.capacity) {
          throw new OrderError(
            "Rider capacity has been reached",
            409
          );
        }

        // Accept only if the offer remains pending and unexpired.
        const accepted = await tx.riderOffer.updateMany({
          where: {
            id: offerId,
            riderId,
            status: OfferStatus.PENDING,
            expiresAt: { gt: new Date() }
          },
          data: {
            status: OfferStatus.ACCEPTED
          }
        });

        if (accepted.count !== 1) {
          throw new OrderError(
            "Offer expired or was already accepted",
            409
          );
        }

        // Create the active assignment.
        const assignment = await tx.assignment.create({
          data: {
            orderId: offer.orderId,
            riderId,
            active: true
          }
        });

        // Invalidate all other pending offers for this order.
        await tx.riderOffer.updateMany({
          where: {
            orderId: offer.orderId,
            status: OfferStatus.PENDING
          },
          data: {
            status: OfferStatus.REJECTED
          }
        });

        // Update rider status based on remaining capacity.
        const newAssignmentCount = activeAssignmentCount + 1;

        await tx.rider.update({
          where: { id: riderId },
          data: {
            status:
              newAssignmentCount >= rider.capacity
                ? RiderStatus.BUSY
                : RiderStatus.AVAILABLE
          }
        });

        return {
          success: true,
          message: "Order offer accepted successfully",
          assignment
        };
      },
      {
        maxWait: 5000,
        timeout: 15000
      }
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new OrderError(
        "Order or rider assignment conflicts with another request",
        409
      );
    }

    throw error;
  }
}

// =====================================================
// EXPIRE RIDER OFFER
// =====================================================

export async function expireRiderOffer(
  offerId: string
): Promise<void> {
  const now = new Date();

  // Conditional update prevents duplicate expiry processing.
  const result = await prisma.riderOffer.updateMany({
    where: {
      id: offerId,
      status: OfferStatus.PENDING,
      expiresAt: {
        lte: now
      }
    },
    data: {
      status: OfferStatus.EXPIRED
    }
  });

  if (result.count !== 1) {
    return;
  }

  const offer = await prisma.riderOffer.findUnique({
    where: { id: offerId },
    select: {
      orderId: true
    }
  });

  if (offer) {
    await enqueueDispatch(
      offer.orderId,
      "OFFER_EXPIRED"
    );
  }

  console.log(`Rider offer expired: ${offerId}`);
}
