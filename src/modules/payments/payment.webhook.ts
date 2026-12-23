
import type { Request, Response } from "express";
import {
  createHmac,
  timingSafeEqual
} from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../../config/database";

interface PaymentWebhookPayload {
  id: string;
  type: string;
  data: {
    order_id: string;
    amount: number | string;
  };
}

function verifySignature(
  rawBody: Buffer,
  header: string,
  secret: string
): boolean {
  const parts = header.split(",");

  const timestampPart = parts.find(part =>
    part.trim().startsWith("t=")
  );

  const signaturePart = parts.find(part =>
    part.trim().startsWith("v1=")
  );

  if (!timestampPart || !signaturePart) {
    return false;
  }

  const timestamp = timestampPart.trim().slice(2);
  const signature = signaturePart.trim().slice(3);

  if (!/^\d+$/.test(timestamp)) {
    return false;
  }

  if (!/^[a-f0-9]{64}$/i.test(signature)) {
    return false;
  }

  // Reject signatures older than five minutes.
  const timestampNumber = Number(timestamp);

  if (
    !Number.isSafeInteger(timestampNumber) ||
    Math.abs(Date.now() / 1000 - timestampNumber) > 300
  ) {
    return false;
  }

  const signedPayload =
    `${timestamp}.${rawBody.toString("utf8")}`;

  const expectedSignature = createHmac("sha256", secret)
    .update(signedPayload)
    .digest("hex");

  const expectedBuffer = Buffer.from(
    expectedSignature,
    "hex"
  );

  const receivedBuffer = Buffer.from(
    signature,
    "hex"
  );

  return (
    expectedBuffer.length === receivedBuffer.length &&
    timingSafeEqual(expectedBuffer, receivedBuffer)
  );
}

export async function paymentWebhookController(
  req: Request,
  res: Response
): Promise<void> {
  const secret = process.env.WEBHOOK_SECRET;

  if (!secret) {
    console.error("WEBHOOK_SECRET is not configured");

    res.status(500).json({
      success: false,
      error: "Payment webhook is not configured"
    });
    return;
  }

  const signatureHeader = req.header("X-Signature");

  if (!signatureHeader || !Buffer.isBuffer(req.body)) {
    res.status(400).json({
      success: false,
      error: "Missing signature or invalid request body"
    });
    return;
  }

  const rawBody = req.body as Buffer;

  if (
    !verifySignature(
      rawBody,
      signatureHeader,
      secret
    )
  ) {
    res.status(401).json({
      success: false,
      error: "Invalid or expired webhook signature"
    });
    return;
  }

  let payload: PaymentWebhookPayload;

  try {
    payload = JSON.parse(
      rawBody.toString("utf8")
    ) as PaymentWebhookPayload;
  } catch {
    res.status(400).json({
      success: false,
      error: "Invalid JSON payload"
    });
    return;
  }

  if (
    !payload ||
    typeof payload.id !== "string" ||
    !payload.id.trim() ||
    payload.type !== "payment.succeeded" ||
    !payload.data ||
    typeof payload.data.order_id !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payload.data.order_id) ||
    !["string", "number"].includes(typeof payload.data.amount)
  ) {
    res.status(400).json({
      success: false,
      error: "Invalid payment webhook payload"
    });
    return;
  }

  let amount: Prisma.Decimal;

  try {
    amount = new Prisma.Decimal(payload.data.amount);

    if (!amount.isFinite() || amount.lessThan(0)) {
      throw new Error("Invalid amount");
    }
  } catch {
    res.status(400).json({
      success: false,
      error: "Invalid payment amount"
    });
    return;
  }

  try {
    const result = await prisma.$transaction(async tx => {
      // Unique event ID prevents duplicate webhook processing.
      await tx.webhookEvent.create({
        data: {
          eventId: payload.id,
          eventType: payload.type,
          processed: false
        }
      });

      const payment = await tx.payment.findUnique({
        where: {
          orderId: payload.data.order_id
        }
      });

      if (!payment) {
        throw new Error("PAYMENT_NOT_FOUND");
      }

      if (!payment.amount.equals(amount)) {
        throw new Error("PAYMENT_AMOUNT_MISMATCH");
      }

      if (payment.status === "REFUNDED") {
        throw new Error("PAYMENT_ALREADY_REFUNDED");
      }

      // A different event may confirm an already-paid order.
      if (payment.status === "SUCCEEDED") {
        await tx.webhookEvent.update({
          where: {
            eventId: payload.id
          },
          data: {
            processed: true
          }
        });

        return {
          alreadyPaid: true
        };
      }

      await tx.payment.update({
        where: {
          id: payment.id
        },
        data: {
          status: "SUCCEEDED"
        }
      });

      await tx.webhookEvent.update({
        where: {
          eventId: payload.id
        },
        data: {
          processed: true
        }
      });

      // The future dispatch worker will consume this event.
      await tx.outboxEvent.create({
        data: {
          eventType: "PAYMENT_SUCCEEDED",
          aggregateId: payload.data.order_id,
          payload: {
            orderId: payload.data.order_id,
            paymentStatus: "SUCCEEDED"
          }
        }
      });

      return {
        alreadyPaid: false
      };
    });

    res.status(200).json({
      success: true,
      message: result.alreadyPaid
        ? "Payment was already confirmed"
        : "Payment confirmed successfully",
      alreadyPaid: result.alreadyPaid
    });

  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      res.status(200).json({
        success: true,
        message: "Webhook event already processed",
        duplicate: true
      });
      return;
    }

    if (error instanceof Error) {
      if (error.message === "PAYMENT_NOT_FOUND") {
        res.status(404).json({
          success: false,
          error: "Payment not found"
        });
        return;
      }

      if (error.message === "PAYMENT_AMOUNT_MISMATCH") {
        res.status(400).json({
          success: false,
          error: "Payment amount does not match order amount"
        });
        return;
      }

      if (error.message === "PAYMENT_ALREADY_REFUNDED") {
        res.status(409).json({
          success: false,
          error: "Payment has already been refunded"
        });
        return;
      }
    }

    console.error("Payment webhook error:", error);

    res.status(500).json({
      success: false,
      error: "Unable to process payment webhook"
    });
  }
}
