
export interface SupportOrderContext {
  orderId: string;
  status: string;
  payment: {
    status: string;
  } | null;
  eta: {
    distanceKm: number;
    etaMinutes: number;
  } | null;
}

export function containsUnsupportedClaims(
  answer: string,
  etaAvailable: boolean,
  paymentStatus: string | null
): boolean {
  const normalized = answer.toLowerCase();

  // Reject invented delivery times.
  if (!etaAvailable) {
    const specificEtaPatterns = [
      /\b(?:in|within|after)\s+\d+\s*(?:minutes?|mins?|hours?|hrs?)\b/i,
      /\b(?:arrive|delivered|reach)\s+(?:by|at)\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?\b/i,
      /\b(?:eta|delivery time)\s*(?:is|:)\s*\d+\s*(?:minutes?|mins?|hours?|hrs?)\b/i
    ];

    if (specificEtaPatterns.some(pattern => pattern.test(answer))) {
      return true;
    }

    // Reject unsupported promises of a future ETA.
    const futureEtaPatterns = [
      /\b(?:once|after|when)\b.{0,100}\b(?:eta|delivery estimate|arrival time|delivery time)\b.{0,100}\b(?:will|can|shall|be provided|be available)\b/i,
      /\b(?:once|after|when)\b.{0,100}\b(?:payment|confirmation)\b.{0,100}\b(?:will|can)\b.{0,100}\b(?:provide|available|receive)\b/i
    ];

    if (futureEtaPatterns.some(pattern => pattern.test(normalized))) {
      return true;
    }
  }

  // Pending payment does not automatically establish
  // the cause of a missing ETA or restaurant delay.
  if (paymentStatus === "PENDING") {
    const paymentCausePatterns = [
      /\b(?:eta|delivery estimate|arrival time|delivery time)\b.{0,100}\b(?:because|due to|as a result of)\b.{0,50}\bpayment\b/i,
      /\b(?:because|due to|as a result of)\b.{0,50}\bpayment\b.{0,100}\b(?:eta|delivery estimate|arrival time|delivery time)\b/i,
      /\bpayment\b.{0,100}\b(?:preventing|blocking|stopping|delaying)\b.{0,100}\b(?:order|restaurant|delivery)\b/i
    ];

    if (paymentCausePatterns.some(pattern => pattern.test(normalized))) {
      return true;
    }
  }

  return false;
}

export function buildSafeResponse(
  order: SupportOrderContext
): string {
  const statusMessages: Record<string, string> = {
    PLACED:
      "Your order has been placed and is awaiting restaurant confirmation.",

    ACCEPTED:
      "The restaurant has accepted your order. It has not yet been marked ready.",

    READY:
      "Your order is ready for pickup.",

    PICKED_UP:
      "Your order has been picked up and is on its way to the delivery location.",

    DELIVERED:
      "Your order has been delivered.",

    CANCELLED:
      "Your order has been cancelled."
  };

  const statusMessage =
    statusMessages[order.status] ??
    `Your current order status is ${order.status}.`;

  const paymentMessage = order.payment
    ? order.payment.status === "PENDING"
      ? "Your payment has not yet been successfully confirmed."
      : order.payment.status === "SUCCEEDED"
        ? "Your payment was successfully processed."
        : `Your payment status is ${order.payment.status}.`
    : "Payment information is currently unavailable.";

  const etaMessage = order.eta
    ? `The current estimated delivery time is ${order.eta.etaMinutes} minutes.`
    : "A reliable delivery estimate is currently unavailable.";

  return `${statusMessage} ${paymentMessage} ${etaMessage}`;
}
