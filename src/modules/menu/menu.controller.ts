
import type { Request, Response } from "express";
import { getRestaurantMenu } from "./menu.service";

export async function getMenuController(
  req: Request,
  res: Response
): Promise<void> {
  const restaurantId = req.params.restaurantId;

  if (
    typeof restaurantId !== "string" ||
    !restaurantId.trim()
  ) {
    res.status(400).json({
      success: false,
      error: "Invalid restaurant ID"
    });
    return;
  }

  try {
    const result = await getRestaurantMenu(
      restaurantId.trim()
    );

    if (!result) {
      res.status(404).json({
        success: false,
        error: "Restaurant not found"
      });
      return;
    }

    res.status(200).json({
      success: true,
      ...result
    });
  } catch (error) {
    console.error("Get restaurant menu error:", error);

    res.status(500).json({
      success: false,
      error: "Unable to retrieve restaurant menu"
    });
  }
}
