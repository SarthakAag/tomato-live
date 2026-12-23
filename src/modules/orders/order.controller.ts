
import type { Request, Response } from "express";

import {
  createOrder,
  getCustomerOrder,
  OrderError
} from "./order.service";

import { createOrderSchema } from "./order.schema";

/**
 * POST /api/orders
 * Create a new customer order.
 */
export async function createOrderController(
  req: Request,
  res: Response
): Promise<void> {
  // 1. Authentication
  const user = req.authUser;

  if (!user) {
    res.status(401).json({
      success: false,
      error: "Authentication required"
    });
    return;
  }

  // 2. Validate idempotency key
  const key = req.header("Idempotency-Key")?.trim();

  if (
    !key ||
    key.length < 8 ||
    key.length > 128
  ) {
    res.status(400).json({
      success: false,
      error: "A valid Idempotency-Key header is required",
      details: "Key must contain between 8 and 128 characters"
    });
    return;
  }

  // 3. Validate request body
  const validation = createOrderSchema.safeParse(req.body);

  if (!validation.success) {
    res.status(400).json({
      success: false,
      error: "Validation failed",
      details: validation.error.issues
    });
    return;
  }

  try {
    // 4. Create order
    const result = await createOrder(
      user.id,
      key,
      validation.data
    );

    // 5. Return response
    res.status(result.replayed ? 200 : 201).json({
      success: true,
      message: result.replayed
        ? "Existing order returned successfully"
        : "Order created successfully",
      replayed: result.replayed,
      order: result.order
    });

  } catch (error) {
    // Known business errors
    if (error instanceof OrderError) {
      res.status(error.statusCode).json({
        success: false,
        error: error.message
      });
      return;
    }

    console.error("Order creation error:", error);

    res.status(500).json({
      success: false,
      error: "Unable to create order"
    });
  }
}

/**
 * GET /api/orders/:id
 * Retrieve an order belonging to the authenticated customer.
 */
export async function getOrderController(
  req: Request,
  res: Response
): Promise<void> {
  // 1. Authentication
  const user = req.authUser;

  if (!user) {
    res.status(401).json({
      success: false,
      error: "Authentication required"
    });
    return;
  }

  // 2. Extract and validate route parameter
  const orderId = req.params.id;

  if (
    typeof orderId !== "string" ||
    !orderId.trim()
  ) {
    res.status(400).json({
      success: false,
      error: "Invalid order ID"
    });
    return;
  }

  const normalizedOrderId = orderId.trim();

  // 3. Validate UUID format
  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  if (!uuidRegex.test(normalizedOrderId)) {
    res.status(400).json({
      success: false,
      error: "Order ID must be a valid UUID"
    });
    return;
  }

  try {
    // 4. Fetch customer's order
    const order = await getCustomerOrder(
      user.id,
      normalizedOrderId
    );

    // 5. Return order
    res.status(200).json({
      success: true,
      order
    });

  } catch (error) {
    // Known business errors
    if (error instanceof OrderError) {
      res.status(error.statusCode).json({
        success: false,
        error: error.message
      });
      return;
    }

    console.error("Get order error:", error);

    res.status(500).json({
      success: false,
      error: "Unable to retrieve order"
    });
  }
}
