import { Router } from "express";
import { z } from "zod";
import { authenticate, me } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { rateLimit } from "../../middleware/rateLimit";
import { asyncHandler, created, ok } from "../../utils/http";
import * as reports from "./reports.service";

export const reportsRouter = Router();
reportsRouter.use(authenticate);

const createBody = z
  .object({
    targetType: z.enum(["MESSAGE", "USER", "CONVERSATION"]),
    targetId: z.string().min(1).max(40),
    reason: z.enum(["SPAM", "HARASSMENT", "INAPPROPRIATE", "IMPERSONATION", "OTHER"]),
    details: z.string().trim().max(1000).optional(),
  })
  .strict();

reportsRouter.post(
  "/",
  rateLimit({ name: "report-create", windowSec: 3600, max: 10, by: "user" }), // cegah banjir laporan palsu
  validate({ body: createBody }),
  asyncHandler(async (req, res) => created(res, await reports.createReport(me(req).id, req.body)))
);

reportsRouter.get(
  "/mine",
  asyncHandler(async (req, res) => ok(res, await reports.listMyReports(me(req).id)))
);
