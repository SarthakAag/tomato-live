
import type { Request, Response } from "express";
import { OrderStatus } from "@prisma/client";

import {
  getRestaurantOrders,
  updateRestaurantOrderStatus
} from "./restaurant.service";

import { OrderError } from "../orders/order.service";

/**
 * GET /api/restaurants/orders
 * Retrieve orders belonging to the authenticated restaurant.
 *
 * Optional query:
 * ?status=PLACED
 * ?status=ACCEPTED
 * ?status=READY
 */
export async function getRestaurantOrdersController(
  req: Request,
  res: Response
): Promise<void> {
  const user = req.authUser;

  // Authentication check
  if (!user) {
    res.status(401).json({
      success: false,
      error: "Authentication required"
    });
    return;
  }

  try {
    // Optional order status filter
    const statusValue = req.query.status;

    let status: OrderStatus | undefined;

    if (statusValue !== undefined) {
      if (
        typeof statusValue !== "string" ||
        !Object.values(OrderStatus).includes(
          statusValue as OrderStatus
        )
      ) {
        res.status(400).json({
          success: false,
          error: "Invalid order status",
          allowedStatuses: Object.values(OrderStatus)
        });
        return;
      }

      status = statusValue as OrderStatus;
    }

    // Retrieve restaurant orders
    const orders = await getRestaurantOrders(
      user.id,
      status
    );

    res.status(200).json({
      success: true,
      count: orders.length,
      orders
    });

  } catch (error) {
    if (error instanceof OrderError) {
      res.status(error.statusCode).json({
        success: false,
        error: error.message
      });
      return;
    }

    console.error("Restaurant orders error:", error);

    res.status(500).json({
      success: false,
      error: "Unable to retrieve restaurant orders"
    });
  }
}

/**
 * POST /api/restaurants/orders/:orderId/status
 *
 * Allowed transitions:
 * PLACED   -> ACCEPTED / CANCELLED
 * ACCEPTED -> READY / CANCELLED
 */
export async function updateRestaurantOrderStatusController(
  req: Request,
  res: Response
): Promise<void> {
  const user = req.authUser;

  // Authentication check
  if (!user) {
    res.status(401).json({
      success: false,
      error: "Authentication required"
    });
    return;
  }

  // Validate order ID
  const orderId = req.params.orderId;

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

  // Validate requested status
  const nextStatus = req.body?.status;

  const allowedStatuses: OrderStatus[] = [
    OrderStatus.ACCEPTED,
    OrderStatus.READY,
    OrderStatus.CANCELLED
  ];

  if (
    typeof nextStatus !== "string" ||
    !allowedStatuses.includes(nextStatus as OrderStatus)
  ) {
    res.status(400).json({
      success: false,
      error: "Status must be ACCEPTED, READY or CANCELLED",
      allowedStatuses
    });
    return;
  }

  try {
    // Update restaurant order status
    const order = await updateRestaurantOrderStatus(
      user.id,
      orderId,
      nextStatus as OrderStatus
    );

    res.status(200).json({
      success: true,
      message: `Order status updated to ${nextStatus}`,
      order
    });

  } catch (error) {
    if (error instanceof OrderError) {
      res.status(error.statusCode).json({
        success: false,
        error: error.message
      });
      return;
    }

    console.error("Restaurant status update error:", error);

    res.status(500).json({
      success: false,
      error: "Unable to update order status"
    });
  }
}
