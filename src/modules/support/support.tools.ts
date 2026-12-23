
import { prisma } from "../../config/database";
import { calculateEta } from "../tracking/eta.service";

export async function getCustomerOrderContext(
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
    include: {
      restaurant: {
        select: {
          name: true,
          lat: true,
          lng: true
        }
      },
      payment: true,
      items: {
        include: {
          menuItem: {
            select: {
              name: true
            }
          }
        }
      },
      assignments: {
        where: {
          active: true
        },
        orderBy: {
          createdAt: "desc"
        },
        take: 1,
        include: {
          rider: {
            include: {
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

  let eta: {
    distanceKm: number;
    etaMinutes: number;
  } | null = null;

  if (
    rider &&
    rider.lat !== null &&
    rider.lng !== null
  ) {
    eta = calculateEta(
      rider.lat,
      rider.lng,
      order.deliveryLat,
      order.deliveryLng
    );
  }

  return {
    orderId: order.id,
    status: order.status,
    total: order.total.toString(),
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),

    items: order.items.map((item) => ({
      name: item.menuItem.name,
      quantity: item.quantity,
      unitPrice: item.unitPrice.toString(),
      subtotal: item.subtotal.toString()
    })),

    restaurant: {
      name: order.restaurant.name
    },

    payment: order.payment
      ? {
          status: order.payment.status,
          amount: order.payment.amount.toString()
        }
      : null,

    rider: rider
      ? {
          name: rider.user.name,
          phone: rider.user.phone,
          status: rider.status,
          location:
            rider.lat !== null && rider.lng !== null
              ? {
                  lat: rider.lat,
                  lng: rider.lng
                }
              : null
        }
      : null,

    eta
  };
}
