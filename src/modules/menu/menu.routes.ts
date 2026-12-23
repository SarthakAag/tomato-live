
import { Router } from "express";
import { getMenuController } from "./menu.controller";

const router = Router();

router.get("/:restaurantId", getMenuController);

export default router;
