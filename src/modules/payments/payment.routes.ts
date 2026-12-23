
import express, { Router } from "express";
import { paymentWebhookController } from "./payment.webhook";

const router = Router();

// Preserve the original request body for HMAC verification.
router.post(
  "/webhook",
  express.raw({ type: "application/json" }),
  paymentWebhookController
);

export default router;
