
import { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { askSupport } from "./support.service";
import { OrderError } from "../orders/order.service";

const supportSchema = z.object({
  orderId: z.string().uuid(),
  question: z.string().trim().min(3).max(1000)
});

export async function askSupportController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const parsed = supportSchema.safeParse(req.body);

    if (!parsed.success) {
      throw new OrderError(
        "Valid orderId and question are required",
        400
      );
    }

    const result = await askSupport({
      userId: req.authUser!.id,
      orderId: parsed.data.orderId,
      question: parsed.data.question
    });

    res.status(200).json({
      success: true,
      support: result
    });
  } catch (error) {
    next(error);
  }
}
