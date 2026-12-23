
import {
  OfferStatus,
  OrderStatus,
  PaymentStatus,
  RiderStatus
} from "@prisma/client";
import { prisma } from "../../config/database";
import { redis } from "../../config/redis";
import { enqueueOfferTimeout } from "./dispatch.queue";

const SEARCH_RADIUS_KM = 5;
const MAX_CANDIDATES = 50;
const OFFER_DURATION_MS = 120_000;

interface GeoCandidate {
  riderId: string;
  distanceKm: number;
}

async function findNearbyRiders(
  lat: number,
  lng: number
): Promise<GeoCandidate[]> {
  const result: unknown = await redis.call(
    "GEOSEARCH",
    "riders:geo",
    "FROMLONLAT",
    String(lng),
    String(lat),
    "BYRADIUS",
    String(SEARCH_RADIUS_KM),
    "km",
    "ASC",
    "COUNT",
    String(MAX_CANDIDATES),
    "WITHDIST"
  );

  if (!Array.isArray(result)) return [];

  return result
    .filter(
      (entry): entry is [string, string] =>
        Array.isArray(entry) &&
        typeof entry[0] === "string" &&
        typeof entry[1] === "string"
    )
    .map(([riderId, distance]) => ({
      riderId,
      distanceKm: Number(distance)
    }))
    .filter((candidate) => Number.isFinite(candidate.distanceKm));
}

export async function dispatchOrder(orderId: string): Promise<void> {
  const result = await prisma.$transaction(async (tx) => {
    // Serialize dispatch attempts for this order.
    const lockedOrders = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "Order"
      WHERE "id" = ${orderId}::uuid
      FOR UPDATE
    `;

    if (lockedOrders.length === 0) return null;

    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: {
        payment: true,
        restaurant: {
          select: { lat: true, lng: true }
        }
      }
    });

    if (
      !order ||
      order.status !== OrderStatus.READY ||
      order.payment?.status !== PaymentStatus.SUCCEEDED
    ) {
      return null;
    }

    const activeAssignment = await tx.assignment.findFirst({
      where: {
        orderId,
        active: true
      }
    });

    if (activeAssignment) return null;

    // If an offer already exists, ensure its timeout is scheduled.
    const pendingOffer = await tx.riderOffer.findFirst({
      where: {
        orderId,
        status: OfferStatus.PENDING
      },
      select: { id: true }
    });

    if (pendingOffer) {
      return { offerId: pendingOffer.id };
    }

    const geoCandidates = await findNearbyRiders(
      order.restaurant.lat,
      order.restaurant.lng
    );

    if (geoCandidates.length === 0) return null;

    const candidateIds = geoCandidates.map(
      (candidate) => candidate.riderId
    );

    const previouslyOffered = await tx.riderOffer.findMany({
      where: {
        orderId,
        riderId: { in: candidateIds }
      },
      select: { riderId: true }
    });

    const excludedRiders = new Set(
      previouslyOffered.map((offer) => offer.riderId)
    );

    const riders = await tx.rider.findMany({
      where: {
        id: { in: candidateIds },
        status: {
          in: [RiderStatus.AVAILABLE, RiderStatus.BUSY]
        },
        user: { isActive: true }
      },
      include: {
        assignments: {
          where: { active: true },
          select: { id: true }
        }
      }
    });

    const riderById = new Map(
      riders.map((rider) => [rider.id, rider])
    );

    let selectedRiderId: string | null = null;

    for (const candidate of geoCandidates) {
      if (excludedRiders.has(candidate.riderId)) continue;

      const rider = riderById.get(candidate.riderId);
      if (!rider) continue;

      const heartbeatExists = await redis.exists(
        `rider:last_seen:${rider.id}`
      );

      if (!heartbeatExists) continue;

      if (rider.assignments.length >= rider.capacity) continue;

      selectedRiderId = rider.id;
      break;
    }

    if (!selectedRiderId) return null;

    const offer = await tx.riderOffer.create({
      data: {
        orderId,
        riderId: selectedRiderId,
        status: OfferStatus.PENDING,
        expiresAt: new Date(Date.now() + OFFER_DURATION_MS)
      }
    });

    return { offerId: offer.id };
  });

  if (result?.offerId) {
    await enqueueOfferTimeout(result.offerId);
    console.log(
      `Dispatch offer created: order=${orderId}, offer=${result.offerId}`
    );
  } else {
    console.log(`No eligible rider found for order ${orderId}`);
  }
}
