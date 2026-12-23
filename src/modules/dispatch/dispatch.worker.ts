
import { Job, Worker } from "bullmq";
import { redis } from "../../config/redis";
import { DISPATCH_QUEUE_NAME } from "../../config/queue";
import { dispatchOrder } from "./dispatch.service";
import { expireRiderOffer } from "./offer.service";

interface DispatchJobData {
  orderId: string;
  reason: string;
}

interface OfferTimeoutJobData {
  offerId: string;
}

export function startDispatchWorker(): Worker {
  const worker = new Worker(
    DISPATCH_QUEUE_NAME,
    async (job: Job) => {
      if (job.name === "dispatch-order") {
        const data = job.data as DispatchJobData;

        console.log(
          `Processing dispatch: order=${data.orderId}, reason=${data.reason}`
        );

        await dispatchOrder(data.orderId);
        return;
      }

      if (job.name === "expire-offer") {
        const data = job.data as OfferTimeoutJobData;

        await expireRiderOffer(data.offerId);
        return;
      }

      throw new Error(`Unknown dispatch job: ${job.name}`);
    },
    {
      connection: redis,
      concurrency: 10
    }
  );

  worker.on("completed", (job) => {
    console.log(`Dispatch job completed: ${job.id}`);
  });

  worker.on("failed", (job, error) => {
    console.error(
      `Dispatch job failed: ${job?.id}`,
      error
    );
  });

  worker.on("error", (error) => {
    console.error("Dispatch worker error:", error);
  });

  console.log("Dispatch worker started");

  return worker;
}
