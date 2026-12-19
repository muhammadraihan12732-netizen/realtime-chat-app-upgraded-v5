import { Router } from "express";
import { z } from "zod";
import { authenticate, me } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { rateLimit } from "../../middleware/rateLimit";
import { asyncHandler, created, noContent, ok } from "../../utils/http";
import { idParam } from "../auth/auth.schemas";
import * as groups from "./groups.service";

export const groupsRouter = Router();
groupsRouter.use(authenticate);

const tokenParam = z.object({ token: z.string().min(10).max(100) });

// Didaftarkan SEBELUM rute /:id/... — path /invites/:token tidak boleh tertangkap sebagai :id.
groupsRouter.get(
  "/invites/:token",
  rateLimit({ name: "invite-preview", windowSec: 60, max: 30, by: "user" }),
  validate({ params: tokenParam }),
  asyncHandler(async (req, res) => ok(res, await groups.previewInvite(me(req).id, req.params.token)))
);

groupsRouter.post(
  "/invites/:token/join",
  rateLimit({ name: "invite-join", windowSec: 60, max: 10, by: "user" }), // batasi tebak-tebakan token
  validate({ params: tokenParam }),
  asyncHandler(async (req, res) => ok(res, await groups.joinViaInvite(me(req).id, req.params.token)))
);

const createInviteBody = z
  .object({
    expiresInHours: z.number().int().min(1).max(24 * 30).nullish(),
    maxUses: z.number().int().min(1).max(1000).nullish(),
  })
  .strict();

groupsRouter.post(
  "/:id/invites",
  validate({ params: idParam, body: createInviteBody }),
  asyncHandler(async (req, res) => created(res, await groups.createInvite(me(req).id, req.params.id, req.body)))
);

groupsRouter.get(
  "/:id/invites",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => ok(res, await groups.listInvites(me(req).id, req.params.id)))
);

groupsRouter.delete(
  "/:id/invites/:inviteId",
  validate({ params: z.object({ id: z.string().min(1).max(40), inviteId: z.string().min(1).max(40) }) }),
  asyncHandler(async (req, res) => {
    await groups.revokeInvite(me(req).id, req.params.id, req.params.inviteId);
    noContent(res);
  })
);
