
import type { Request, Response, NextFunction } from "express";
import type { Role } from "@prisma/client";

export function authorize(...allowedRoles: Role[]) {
  return (
    req: Request,
    res: Response,
    next: NextFunction
  ) => {
    if (!req.authUser) {
      res.status(401).json({
        error: "Authentication required"
      });
      return;
    }

    if (!allowedRoles.includes(req.authUser.role)) {
      res.status(403).json({
        error: "You do not have permission to access this resource"
      });
      return;
    }

    next();
  };
}
