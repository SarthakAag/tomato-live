
import { Router } from "express";
import { Role } from "@prisma/client";

import { authenticate } from "../../middleware/authenticate";
import { authorize } from "../../middleware/authorize";

import {
  updateRiderLocationController,
  getRiderOffersController,
  acceptRiderOfferController,
  updateAssignedOrderStatusController
} from "./rider.controller";

const router = Router();

router.use(authenticate);
router.use(authorize(Role.RIDER));

router.post(
  "/location",
  updateRiderLocationController
);

router.get(
  "/:id/offers",
  getRiderOffersController
);

router.post(
  "/:id/offers/:offerId/accept",
  acceptRiderOfferController
);

router.post(
  "/:id/orders/:orderId/status",
  updateAssignedOrderStatusController
);

export default router;
