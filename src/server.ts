import "dotenv/config";

import app from "./app";
import { prisma } from "./config/database";
import { redis } from "./config/redis";
import { closeTrackingGateway } from "./modules/tracking/tracking.gateway";

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  try {
    await prisma.$connect();
    console.log("PostgreSQL connected successfully");

    await redis.ping();
    console.log("Redis connected successfully");

    const server = app.listen(PORT, () => {
      console.log(`Tomato Live API running on http://localhost:${PORT}`);
      console.log(`Environment: ${process.env.NODE_ENV || "development"}`);
    });

    let shuttingDown = false;

    const shutdown = async (signal: string) => {
      if (shuttingDown) {
        console.log("Shutdown already in progress...");
        return;
      }

      shuttingDown = true;
      console.log(`${signal} received. Shutting down gracefully...`);

      try {
        // Stop accepting new HTTP connections.
        const serverClosed = new Promise<void>((resolve, reject) => {
          server.close((error) => {
            if (error) reject(error);
            else resolve();
          });
        });

        // Close active SSE connections and tracking Redis clients.
        await closeTrackingGateway();

        // Wait for remaining HTTP requests to finish.
        await serverClosed;

        // Close database and main Redis connections.
        await prisma.$disconnect();
        await redis.quit();

        console.log("Server shut down successfully");
        process.exitCode = 0;
      } catch (error) {
        console.error("Shutdown error:", error);
        process.exitCode = 1;
      }
    };

    process.on("SIGINT", () => void shutdown("SIGINT"));
    process.on("SIGTERM", () => void shutdown("SIGTERM"));
  } catch (error) {
    console.error("Failed to start Tomato Live:", error);

    await closeTrackingGateway().catch(() => undefined);
    await prisma.$disconnect().catch(() => undefined);
    redis.disconnect();

    process.exitCode = 1;
  }
}

void startServer();