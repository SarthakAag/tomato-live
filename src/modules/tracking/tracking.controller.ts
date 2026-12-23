
import type { Request, Response } from "express";
import { getOrderTrackingSnapshot } from "./tracking.service";
import {
  subscribeToOrder,
  unsubscribeFromOrder
} from "./tracking.gateway";

export async function trackOrderController(
  req: Request,
  res: Response
): Promise<void> {
  const user = req.authUser;

  if (!user) {
    res.status(401).json({
      success: false,
      error: "Authentication required"
    });
    return;
  }

  const orderId = req.params.id;

  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  if (
    typeof orderId !== "string" ||
    !uuidRegex.test(orderId)
  ) {
    res.status(400).json({
      success: false,
      error: "Invalid order ID"
    });
    return;
  }

  try {
    // Verify ownership before opening the SSE connection.
    const snapshot = await getOrderTrackingSnapshot(
      user.id,
      orderId
    );

    if (!snapshot) {
      res.status(404).json({
        success: false,
        error: "Order not found"
      });
      return;
    }

    res.status(200);
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();

    // Register before sending initial data to avoid missing events.
    subscribeToOrder(orderId, res);

    res.write(
      `event: tracking\n` +
      `data: ${JSON.stringify(snapshot)}\n\n`
    );

    // Keep the SSE connection alive.
    const heartbeat = setInterval(() => {
      if (!res.destroyed && !res.writableEnded) {
        res.write(": keep-alive\n\n");
      }
    }, 15000);

    const cleanup = () => {
      clearInterval(heartbeat);
      unsubscribeFromOrder(orderId, res);
    };

    req.on("close", cleanup);
    res.on("close", cleanup);

  } catch (error) {
    console.error("Order tracking error:", error);

    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        error: "Unable to start order tracking"
      });
    } else {
      res.end();
    }
  }
}
