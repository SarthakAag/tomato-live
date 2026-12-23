
import { Request, Response, NextFunction } from "express";
import { OrderStatus } from "@prisma/client";

import {
  updateRiderLocation,
  updateAssignedOrderStatus
} from "./rider.service";

import {
  getPendingRiderOffers,
  acceptRiderOffer
} from "../dispatch/offer.service";

import { OrderError } from "../orders/order.service";

export async function updateRiderLocationController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const { lat, lng } = req.body;

    if (
      typeof lat !== "number" ||
      typeof lng !== "number" ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      throw new OrderError(
        "Valid numeric latitude and longitude are required",
        400
      );
    }

    const location = await updateRiderLocation(
      req.authUser!.id,
      lat,
      lng
    );

    res.status(200).json({
      success: true,
      message: "Rider location updated",
      location
    });
  } catch (error) {
    next(error);
  }
}

export async function getRiderOffersController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const riderId = req.params.id;

    if (typeof riderId !== "string") {
      throw new OrderError("Invalid rider ID", 400);
    }

    const result = await getPendingRiderOffers(
      req.authUser!.id,
      riderId
    );

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

export async function acceptRiderOfferController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const riderId = req.params.id;
    const offerId = req.params.offerId;

    if (
      typeof riderId !== "string" ||
      typeof offerId !== "string"
    ) {
      throw new OrderError(
        "Invalid rider or offer ID",
        400
      );
    }

    const result = await acceptRiderOffer(
      req.authUser!.id,
      riderId,
      offerId
    );

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

export async function updateAssignedOrderStatusController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const riderId = req.params.id;
    const orderId = req.params.orderId;
    const { status } = req.body;

    if (
      typeof riderId !== "string" ||
      typeof orderId !== "string"
    ) {
      throw new OrderError(
        "Invalid rider or order ID",
        400
      );
    }

    if (
      status !== OrderStatus.PICKED_UP &&
      status !== OrderStatus.DELIVERED
    ) {
      throw new OrderError(
        "Status must be PICKED_UP or DELIVERED",
        400
      );
    }

    const result = await updateAssignedOrderStatus(
      req.authUser!.id,
      riderId,
      orderId,
      status
    );

    res.status(200).json({
      success: true,
      message: `Order status updated to ${status}`,
      order: result
    });
  } catch (error) {
    next(error);
  }
}
