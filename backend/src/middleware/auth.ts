import { NextFunction, Request, Response } from "express";
import { AppConfig } from "../config";
import { verifyAccessToken } from "../security/crypto";
import { NexaOpsStore } from "../store/dataStore";
import { AuthPrincipal } from "../types";

export interface AuthenticatedRequest extends Request {
  principal?: AuthPrincipal;
  rawBody?: string;
}

/** Controls #1, [B-04], [B-11]: Authoritative JWT verification + jti revocation + onboarding/RBAC guards. */
export function createAuthMiddleware(config: AppConfig, store: NexaOpsStore) {
  function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.status(401).json({ error: "UNAUTHORIZED", message: "Bearer token required." });
      return;
    }
    const token = authHeader.slice("Bearer ".length).trim();
    try {
      const claims = verifyAccessToken(token, config.jwtPublicKeyPem);
      if (store.revokedJtis.has(claims.jti)) {
        res.status(401).json({ error: "TOKEN_REVOKED", message: "Access token has been revoked." });
        return;
      }
      const user = store.users.get(claims.sub);
      if (!user || user.status !== "ACTIVE") {
        res.status(401).json({ error: "UNAUTHORIZED", message: "Account inactive or not found." });
        return;
      }
      req.principal = {
        ...claims,
        systemRole: user.systemRole,
        activeDepartment: user.activeDepartment,
        isOnboarded: user.isOnboarded,
      };
      next();
    } catch {
      res.status(401).json({ error: "UNAUTHORIZED", message: "Invalid or expired access token." });
    }
  }

  /** [B-04]: Blocks unverified UNASSIGNED public registrants from internal company routes. */
  function requireOnboarded(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    if (!req.principal) {
      res.status(401).json({ error: "UNAUTHORIZED", message: "Authentication required." });
      return;
    }
    if (
      req.principal.systemRole !== "ADMIN" &&
      (!req.principal.isOnboarded || req.principal.activeDepartment === "UNASSIGNED")
    ) {
      res.status(403).json({
        error: "ONBOARDING_REQUIRED",
        message: "Complete onboarding offer-code verification before accessing internal resources.",
      });
      return;
    }
    next();
  }

  function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    if (!req.principal) {
      res.status(401).json({ error: "UNAUTHORIZED", message: "Authentication required." });
      return;
    }
    if (req.principal.systemRole !== "ADMIN") {
      res.status(403).json({ error: "FORBIDDEN", message: "Admin privilege required." });
      return;
    }
    next();
  }

  function requireHrOrAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    if (!req.principal) {
      res.status(401).json({ error: "UNAUTHORIZED", message: "Authentication required." });
      return;
    }
    const allowed =
      req.principal.systemRole === "ADMIN" ||
      (req.principal.isOnboarded && req.principal.activeDepartment === "HUMAN_RESOURCES");
    if (!allowed) {
      res.status(403).json({
        error: "FORBIDDEN",
        message: "Restricted to Admin or onboarded Human Resources personnel.",
      });
      return;
    }
    next();
  }

  return { requireAuth, requireOnboarded, requireAdmin, requireHrOrAdmin };
}
