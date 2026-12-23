
import { prisma } from "../../config/database";

const AVERAGE_SPEED_KMH = 25;

function calculateDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRadians = (degrees: number) => degrees * Math.PI / 180;

  const earthRadiusKm = 6371;

  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
    Math.cos(toRadians(lat2)) *
    Math.sin(dLng / 2) ** 2;

  return 2 * earthRadiusKm *
    Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function getOrderTrackingSnapshot(
  customerUserId: string,
  orderId: string
) {
  const order = await prisma.order.findFirst({
    where: {
      id: orderId,
      customer: {
        userId: customerUserId
      }
    },
    include: {
      restaurant: {
        select: {
          name: true,
          lat: true,
          lng: true
        }
      },
      assignments: {
        where: {
          active: true
        },
        take: 1,
        include: {
          rider: {
            select: {
              id: true,
              lat: true,
              lng: true,
              status: true,
              user: {
                select: {
                  name: true,
                  phone: true
                }
              }
            }
          }
        }
      }
    }
  });

  if (!order) {
    return null;
  }

  const assignment = order.assignments[0];
  const rider = assignment?.rider;

  let distanceKm: number | null = null;
  let etaMinutes: number | null = null;

  if (
    rider?.lat != null &&
    rider?.lng != null
  ) {
    distanceKm = calculateDistanceKm(
      rider.lat,
      rider.lng,
      order.deliveryLat,
      order.deliveryLng
    );

    etaMinutes = Math.ceil(
      (distanceKm / AVERAGE_SPEED_KMH) * 60
    );
  }

  return {
    orderId: order.id,
    status: order.status,
    total: order.total,
    restaurant: order.restaurant,
    deliveryLocation: {
      lat: order.deliveryLat,
      lng: order.deliveryLng
    },
    rider: rider
      ? {
          id: rider.id,
          name: rider.user.name,
          phone: rider.user.phone,
          status: rider.status,
          location:
            rider.lat != null && rider.lng != null
              ? {
                  lat: rider.lat,
                  lng: rider.lng
                }
              : null
        }
      : null,
    distanceKm:
      distanceKm == null
        ? null
        : Number(distanceKm.toFixed(2)),
    etaMinutes,
    updatedAt: order.updatedAt
  };
}
