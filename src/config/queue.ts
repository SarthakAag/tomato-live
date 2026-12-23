
import { Queue } from "bullmq";
import { redis } from "./redis";

export const DISPATCH_QUEUE_NAME = "tomato-dispatch";

export const dispatchQueue = new Queue(DISPATCH_QUEUE_NAME, {
  connection: redis,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: "exponential",
      delay: 1000
    },
    removeOnComplete: {
      age: 24 * 60 * 60,
      count: 10000
    },
    removeOnFail: {
      age: 7 * 24 * 60 * 60,
      count: 10000
    }
  }
});
