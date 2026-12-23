
import "dotenv/config";

import express from "express";
import cors from "cors";
import helmet from "helmet";
import pinoHttp from "pino-http";
import swaggerUi from "swagger-ui-express";

import { prisma } from "./config/database";
import { redis } from "./config/redis";
import swaggerSpec from "./docs/swagger";

import authRoutes from "./modules/auth/auth.routes";
import orderRoutes from "./modules/orders/order.routes";
import menuRoutes from "./modules/menu/menu.routes";
import restaurantRoutes from "./modules/restaurants/restaurant.routes";
import paymentRoutes from "./modules/payments/payment.routes";
import riderRoutes from "./modules/riders/rider.routes";
import trackingRoutes from "./modules/tracking/tracking.routes";
import supportRoutes from "./modules/support/support.routes";

const app = express();

// Security middleware
app.use(helmet());
app.use(cors());

// Request logging with sensitive-header redaction
app.use(
  pinoHttp({
    redact: {
      paths: [
        "req.headers.authorization",
        "req.headers.cookie"
      ],
      censor: "[REDACTED]"
    }
  })
);

// Payment webhook must be registered before express.json()
// because it requires the original raw request body.
app.use("/api/payments", paymentRoutes);

// JSON parser for remaining API routes
app.use(express.json());

// Swagger API documentation UI
app.use(
  "/docs",
  swaggerUi.serve,
  swaggerUi.setup(swaggerSpec)
);

// Swagger OpenAPI JSON specification
app.get("/docs-json", (_req, res) => {
  res.status(200).json(swaggerSpec);
});

// API routes
app.use("/api/auth", authRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/menu", menuRoutes);
app.use("/api/restaurants", restaurantRoutes);
app.use("/api/riders", riderRoutes);
app.use("/api/orders", trackingRoutes);
app.use("/api/support", supportRoutes);

// Liveness check
app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "success",
    message: "Tomato Live API is running"
  });
});

// Readiness check
app.get("/ready", async (_req, res) => {
  const checks = {
    database: "unavailable",
    redis: "unavailable"
  };

  try {
    await prisma.$queryRaw`SELECT 1`;
    checks.database = "available";
  } catch (error) {
    console.error("Database readiness check failed:", error);
  }

  try {
    await redis.ping();
    checks.redis = "available";
  } catch (error) {
    console.error("Redis readiness check failed:", error);
  }

  const isReady =
    checks.database === "available" &&
    checks.redis === "available";

  return res.status(isReady ? 200 : 503).json({
    status: isReady ? "success" : "error",
    message: isReady
      ? "Tomato Live API is ready"
      : "One or more dependencies are unavailable",
    checks
  });
});

export default app;
