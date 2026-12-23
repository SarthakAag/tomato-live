
import { Router } from "express";
import { Role } from "@prisma/client";

import { authenticate } from "../../middleware/authenticate";
import { authorize } from "../../middleware/authorize";

import {
  createOrderController,
  getOrderController
} from "./order.controller";

const router = Router();

router.use(authenticate);
router.use(authorize(Role.CUSTOMER));

router.post("/", createOrderController);
router.get("/:id", getOrderController);

export default router;
