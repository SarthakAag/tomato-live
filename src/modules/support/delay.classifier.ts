
export interface OrderSupportContext {
  status: string;
  payment: {
    status: string;
  } | null;
  rider: {
    status: string;
    location: {
      lat: number;
      lng: number;
    } | null;
  } | null;
  eta: {
    distanceKm: number;
    etaMinutes: number;
  } | null;
}

export function classifyOrderDelay(
  order: OrderSupportContext
) {
  if (
    order.payment?.status === "PENDING" ||
    order.payment?.status === "FAILED"
  ) {
    return {
      category: "PAYMENT",
      explanation: "Payment has not been successfully confirmed."
    };
  }

  if (order.status === "PLACED") {
    return {
      category: "RESTAURANT_CONFIRMATION",
      explanation: "The restaurant has not yet accepted the order."
    };
  }

  if (order.status === "ACCEPTED") {
    return {
      category: "RESTAURANT_PREPARATION",
      explanation: "The restaurant has accepted the order but has not marked it ready."
    };
  }

  if (order.status === "READY" && !order.rider) {
    return {
      category: "RIDER_ASSIGNMENT",
      explanation: "The order is ready, but no active rider assignment is available."
    };
  }

  if (order.status === "READY" && order.rider) {
    return {
      category: "RIDER_PICKUP",
      explanation: "A rider has been assigned, but pickup has not yet been confirmed."
    };
  }

  if (order.status === "PICKED_UP" && order.rider) {
    return {
      category: "RIDER_DELIVERY",
      explanation: "The rider has picked up the order and is travelling to the delivery location."
    };
  }

  if (order.status === "DELIVERED") {
    return {
      category: "COMPLETED",
      explanation: "The order has been delivered."
    };
  }

  if (order.status === "CANCELLED") {
    return {
      category: "CANCELLED",
      explanation: "The order has been cancelled."
    };
  }

  return {
    category: "UNKNOWN",
    explanation: "There is insufficient information to determine the reason."
  };
}
