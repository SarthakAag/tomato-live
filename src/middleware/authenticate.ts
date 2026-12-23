
import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { prisma } from "../config/database";

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET must be at least 32 characters");
}

export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const authorization = req.headers.authorization;

    if (!authorization?.startsWith("Bearer ")) {
      res.status(401).json({
        error: "Authentication token required"
      });
      return;
    }

    const token = authorization.slice(7);
    const payload = jwt.verify(token, JWT_SECRET!);

    if (typeof payload === "string" || !payload.sub) {
      res.status(401).json({
        error: "Invalid authentication token"
      });
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true
      }
    });

    if (!user || !user.isActive) {
      res.status(401).json({
        error: "User account is unavailable"
      });
      return;
    }

    req.authUser = {
      id: user.id,
      email: user.email,
      role: user.role
    };

    next();
  } catch {
    res.status(401).json({
      error: "Invalid or expired authentication token"
    });
  }
}
