import type { Response } from "express";
import { redis } from "../../src/config/redis";
import {
  subscribeToOrder,
  unsubscribeFromOrder,
  getSubscriberCount,
  waitForTrackingGateway
} from "../../src/modules/tracking/tracking.gateway";

const TRACKING_CHANNEL = "tomato:tracking:events";

// Separate Redis connection simulating another API instance.
const externalPublisher = redis.duplicate();

describe("Tracking Redis Pub/Sub", () => {
  beforeAll(async () => {
    await externalPublisher.ping();
    await waitForTrackingGateway();
  });

  afterAll(async () => {
    await externalPublisher.quit();
  });

  it("delivers an event published by another API instance", async () => {
    const orderId = "tracking-test-order-001";
    const eventData = {
      status: "PICKED_UP",
      riderId: "rider-test-001"
    };

    let resolveMessage!: (message: string) => void;

    const messageReceived = new Promise<string>((resolve) => {
      resolveMessage = resolve;
    });

    const response = {
      destroyed: false,
      writableEnded: false,
      write: jest.fn((message: string) => {
        resolveMessage(message);
        return true;
      })
    } as unknown as Response;

    subscribeToOrder(orderId, response);

    try {
      expect(getSubscriberCount(orderId)).toBe(1);

      // Simulate an event published by a different API instance.
      await externalPublisher.publish(
        TRACKING_CHANNEL,
        JSON.stringify({
          orderId,
          event: "order_status",
          data: eventData
        })
      );

      const receivedMessage = await Promise.race([
        messageReceived,
        new Promise<never>((_, reject) => {
          setTimeout(
            () => reject(new Error("Tracking event was not received")),
            3000
          );
        })
      ]);

      expect(receivedMessage).toContain("event: order_status");
      expect(receivedMessage).toContain(JSON.stringify(eventData));
      expect(response.write).toHaveBeenCalledTimes(1);
    } finally {
      unsubscribeFromOrder(orderId, response);
    }

    expect(getSubscriberCount(orderId)).toBe(0);
  });
});