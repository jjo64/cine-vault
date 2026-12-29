/**
 * @file tvTracking.routes.ts
 * @description Rutas API para el seguimiento de series episodio por episodio.
 */

import { Router } from "express"
import {
  addEpisodeComment,
  deleteEpisodeComment,
  getContinueWatching,
  getContinueWatchingByUsername,
  getTVTracking,
  rateEpisode,
  toggleEpisodeWatched,
  toggleSeasonFavoriteEpisode,
} from "../controllers/TVTrackingController.js"
import {
  middlewareAutenticacion,
  middlewareAutenticacionOpcional,
} from "../middlewares/auth.middlewares.js"
import { manejadorAsincrono } from "../middlewares/error.middlewares.js"
import {
  validarBody,
  validarParams,
} from "../middlewares/validation.middleware.js"
import {
  createEpisodeCommentSchema,
  favoriteEpisodeSchema,
  rateEpisodeSchema,
  toggleEpisodeSchema,
  tvCommentParamsSchema,
  tvIdParamsSchema,
  tvSeasonParamsSchema,
  tvUsernameParamsSchema,
} from "../schemas/tvTracking.js"

const router = Router()

router.get(
  "/continue-watching",
  middlewareAutenticacion,
  manejadorAsincrono(getContinueWatching)
)

router.get(
  "/continue-watching/user/:username",
  validarParams(tvUsernameParamsSchema),
  manejadorAsincrono(getContinueWatchingByUsername)
)

router.get(
  "/:tvId/tracking",
  middlewareAutenticacionOpcional,
  validarParams(tvIdParamsSchema),
  manejadorAsincrono(getTVTracking)
)

router.post(
  "/:tvId/episodes/toggle",
  middlewareAutenticacion,
  validarParams(tvIdParamsSchema),
  validarBody(toggleEpisodeSchema),
  manejadorAsincrono(toggleEpisodeWatched)
)

router.post(
  "/:tvId/seasons/:seasonNumber/favorite",
  middlewareAutenticacion,
  validarParams(tvSeasonParamsSchema),
  validarBody(favoriteEpisodeSchema),
  manejadorAsincrono(toggleSeasonFavoriteEpisode)
)

router.put(
  "/:tvId/episodes/rating",
  middlewareAutenticacion,
  validarParams(tvIdParamsSchema),
  validarBody(rateEpisodeSchema),
  manejadorAsincrono(rateEpisode)
)

router.post(
  "/:tvId/episodes/comments",
  middlewareAutenticacion,
  validarParams(tvIdParamsSchema),
  validarBody(createEpisodeCommentSchema),
  manejadorAsincrono(addEpisodeComment)
)

router.delete(
  "/comments/:commentId",
  middlewareAutenticacion,
  validarParams(tvCommentParamsSchema),
  manejadorAsincrono(deleteEpisodeComment)
)

export default router
