
import { Router } from "express";
import { Role } from "@prisma/client";
import { authenticate } from "../../middleware/authenticate";
import { authorize } from "../../middleware/authorize";
import {
  getRestaurantOrdersController,
  updateRestaurantOrderStatusController
} from "./restaurant.controller";

const router = Router();

router.use(authenticate);
router.use(authorize(Role.RESTAURANT));

router.get(
  "/orders",
  getRestaurantOrdersController
);

router.post(
  "/orders/:orderId/status",
  updateRestaurantOrderStatusController
);

export default router;
