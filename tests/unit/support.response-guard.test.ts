
import {
  containsUnsupportedClaims,
  buildSafeResponse,
  SupportOrderContext
} from "../../src/modules/support/support.response-guard";

describe("Support response guard", () => {
  const pendingOrder: SupportOrderContext = {
    orderId: "test-order-1",
    status: "PLACED",
    payment: {
      status: "PENDING"
    },
    eta: null
  };

  describe("containsUnsupportedClaims", () => {
    test("rejects payment being blamed for missing ETA", () => {
      const answer =
        "Your ETA is unavailable because of pending payment.";

      expect(
        containsUnsupportedClaims(answer, false, "PENDING")
      ).toBe(true);
    });

    test("rejects invented delivery duration", () => {
      const answer =
        "Your order will arrive in 30 minutes.";

      expect(
        containsUnsupportedClaims(answer, false, "PENDING")
      ).toBe(true);
    });

    test("rejects unsupported future ETA promise", () => {
      const answer =
        "Once payment is confirmed, a delivery time will be provided.";

      expect(
        containsUnsupportedClaims(answer, false, "PENDING")
      ).toBe(true);
    });

    test("allows factual pending payment explanation", () => {
      const answer =
        "Your order is placed. Your payment is still pending. A reliable delivery estimate is currently unavailable.";

      expect(
        containsUnsupportedClaims(answer, false, "PENDING")
      ).toBe(false);
    });

    test("allows factual response when ETA is available", () => {
      const answer =
        "Your estimated delivery time is 15 minutes.";

      expect(
        containsUnsupportedClaims(answer, true, "SUCCEEDED")
      ).toBe(false);
    });

    test("allows delivered order response", () => {
      const answer =
        "Your order has been delivered successfully.";

      expect(
        containsUnsupportedClaims(answer, false, "SUCCEEDED")
      ).toBe(false);
    });

    test("does not flag unrelated payment information", () => {
      const answer =
        "Your payment is pending. Please check your payment method.";

      expect(
        containsUnsupportedClaims(answer, false, "PENDING")
      ).toBe(false);
    });
  });

  describe("buildSafeResponse", () => {
    test("builds a safe response for pending order", () => {
      const answer = buildSafeResponse(pendingOrder);

      expect(answer).toContain("placed");
      expect(answer).toContain("not yet been successfully confirmed");
      expect(answer).toContain("reliable delivery estimate is currently unavailable");
    });

    test("does not invent an ETA", () => {
      const answer = buildSafeResponse(pendingOrder);

      expect(answer).not.toMatch(/\bin \d+ minutes?\b/i);
    });

    test("includes verified ETA when available", () => {
      const order: SupportOrderContext = {
        ...pendingOrder,
        status: "PICKED_UP",
        payment: {
          status: "SUCCEEDED"
        },
        eta: {
          distanceKm: 2.5,
          etaMinutes: 12
        }
      };

      const answer = buildSafeResponse(order);

      expect(answer).toContain("12 minutes");
      expect(answer).toContain("successfully processed");
    });

    test("handles delivered orders", () => {
      const order: SupportOrderContext = {
        ...pendingOrder,
        status: "DELIVERED",
        payment: {
          status: "SUCCEEDED"
        }
      };

      const answer = buildSafeResponse(order);

      expect(answer).toContain("Your order has been delivered.");
    });
  });
});
