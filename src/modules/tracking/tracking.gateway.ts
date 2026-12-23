
import type { Response } from "express";
import { redis } from "../../config/redis";

interface TrackingEvent {
  orderId: string;
  event: string;
  data: unknown;
}

const TRACKING_CHANNEL = "tomato:tracking:events";

// Local SSE connections for this API instance.
const subscribers = new Map<string, Set<Response>>();

// Dedicated Redis connections for Pub/Sub.
const trackingPublisher = redis.duplicate();
const trackingSubscriber = redis.duplicate();

// Log Redis connection errors.
trackingPublisher.on("error", (error) => {
  console.error("Tracking publisher Redis error:", error.message);
});

trackingSubscriber.on("error", (error) => {
  console.error("Tracking subscriber Redis error:", error.message);
});

// Establish subscription before publishing events.
const subscriptionReady = trackingSubscriber
  .subscribe(TRACKING_CHANNEL)
  .then(() => {
    console.log("Tracking Redis Pub/Sub subscription established");
    return true;
  })
  .catch((error: Error) => {
    console.error(
      "Unable to subscribe to tracking events:",
      error.message
    );
    return false;
  });

// Wait until this API instance is subscribed to tracking events.
export async function waitForTrackingGateway(): Promise<void> {
  const ready = await subscriptionReady;

  if (!ready) {
    throw new Error("Tracking Redis subscriber is not ready");
  }
}

// Deliver events to SSE connections on this API instance.
function deliverTrackingEvent(payload: TrackingEvent): void {
  const orderSubscribers = subscribers.get(payload.orderId);

  if (!orderSubscribers || orderSubscribers.size === 0) {
    return;
  }

  const message =
    `event: ${payload.event}\n` +
    `data: ${JSON.stringify(payload.data)}\n\n`;

  for (const response of orderSubscribers) {
    try {
      if (response.destroyed || response.writableEnded) {
        unsubscribeFromOrder(payload.orderId, response);
        continue;
      }

      response.write(message);
    } catch (error) {
      console.error("Tracking event delivery failed:", error);
      unsubscribeFromOrder(payload.orderId, response);
    }
  }
}

// Receive events published by any API instance.
trackingSubscriber.on("message", (channel, message) => {
  if (channel !== TRACKING_CHANNEL) {
    return;
  }

  try {
    const payload = JSON.parse(message) as TrackingEvent;

    if (
      typeof payload.orderId !== "string" ||
      typeof payload.event !== "string" ||
      !("data" in payload)
    ) {
      console.error("Invalid tracking event received from Redis");
      return;
    }

    deliverTrackingEvent(payload);
  } catch (error) {
    console.error("Failed to process Redis tracking event:", error);
  }
});

// Register a local SSE connection.
export function subscribeToOrder(
  orderId: string,
  response: Response
): void {
  if (!subscribers.has(orderId)) {
    subscribers.set(orderId, new Set<Response>());
  }

  subscribers.get(orderId)!.add(response);
}

// Remove a disconnected SSE connection.
export function unsubscribeFromOrder(
  orderId: string,
  response: Response
): void {
  const orderSubscribers = subscribers.get(orderId);

  if (!orderSubscribers) {
    return;
  }

  orderSubscribers.delete(response);

  if (orderSubscribers.size === 0) {
    subscribers.delete(orderId);
  }
}

// Publish events through Redis to all API instances.
export function publishTrackingEvent(
  orderId: string,
  event: string,
  data: unknown
): void {
  const payload: TrackingEvent = {
    orderId,
    event,
    data
  };

  void subscriptionReady
    .then(async (ready) => {
      if (!ready) {
        throw new Error("Tracking Redis subscriber is not ready");
      }

      await trackingPublisher.publish(
        TRACKING_CHANNEL,
        JSON.stringify(payload)
      );
    })
    .catch((error: Error) => {
      console.error(
        "Failed to publish tracking event:",
        error.message
      );
    });
}

// Return the number of local subscribers for diagnostics and tests.
export function getSubscriberCount(orderId: string): number {
  return subscribers.get(orderId)?.size ?? 0;
}

// Gracefully close SSE connections and dedicated Redis connections.
export async function closeTrackingGateway(): Promise<void> {
  // Close all active SSE connections first.
  for (const [orderId, orderSubscribers] of subscribers.entries()) {
    for (const response of orderSubscribers) {
      try {
        if (!response.destroyed && !response.writableEnded) {
          response.end();
        }
      } catch (error) {
        console.error("Failed to close tracking connection:", error);
      }

      unsubscribeFromOrder(orderId, response);
    }
  }

  subscribers.clear();

  // Wait for the initial Redis subscription attempt to finish.
  await subscriptionReady;

  // Close both dedicated Redis connections.
  await Promise.allSettled([
    trackingSubscriber.quit(),
    trackingPublisher.quit()
  ]);

  console.log("Tracking Redis connections closed");
}
