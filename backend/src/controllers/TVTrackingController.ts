/**
 * @file TVTrackingController.ts
 * @description Controlador HTTP para seguimiento por episodios de series de TV.
 */

import { Request, Response } from "express"
import * as tvTrackingService from "../services/tvTracking.services.js"
import type {
  CreateEpisodeCommentDTO,
  FavoriteEpisodeDTO,
  RateEpisodeDTO,
  TVCommentParamsDTO,
  TVIdParamsDTO,
  TVSeasonParamsDTO,
  TVUsernameParamsDTO,
  ToggleEpisodeDTO,
} from "../schemas/tvTracking.js"

export const getTVTracking = async (req: Request, res: Response) => {
  const { tvId } = req.params as unknown as TVIdParamsDTO
  const data = await tvTrackingService.getTVTrackingService(
    tvId,
    req.user?.user_id
  )
  res.json(data)
}

export const toggleEpisodeWatched = async (req: Request, res: Response) => {
  const { tvId } = req.params as unknown as TVIdParamsDTO
  const { season_number, episode_number, watched } =
    req.body as ToggleEpisodeDTO
  const data = await tvTrackingService.toggleEpisodeWatchedService(
    req.user!.user_id,
    tvId,
    season_number,
    episode_number,
    watched
  )
  res.json(data)
}

export const toggleSeasonFavoriteEpisode = async (
  req: Request,
  res: Response
) => {
  const { tvId, seasonNumber } = req.params as unknown as TVSeasonParamsDTO
  const { episode_number } = req.body as FavoriteEpisodeDTO
  const data = await tvTrackingService.toggleSeasonFavoriteEpisodeService(
    req.user!.user_id,
    tvId,
    seasonNumber,
    episode_number
  )
  res.json(data)
}

export const rateEpisode = async (req: Request, res: Response) => {
  const { tvId } = req.params as unknown as TVIdParamsDTO
  const { season_number, episode_number, rating } = req.body as RateEpisodeDTO
  const data = await tvTrackingService.rateEpisodeService(
    req.user!.user_id,
    tvId,
    season_number,
    episode_number,
    rating
  )
  res.json(data)
}

export const addEpisodeComment = async (req: Request, res: Response) => {
  const { tvId } = req.params as unknown as TVIdParamsDTO
  const { season_number, episode_number, content } =
    req.body as CreateEpisodeCommentDTO
  const created = await tvTrackingService.addEpisodeCommentService(
    req.user!.user_id,
    tvId,
    season_number,
    episode_number,
    content
  )
  res.status(201).json(created)
}

export const deleteEpisodeComment = async (req: Request, res: Response) => {
  const { commentId } = req.params as unknown as TVCommentParamsDTO
  await tvTrackingService.deleteEpisodeCommentService(
    req.user!.user_id,
    commentId
  )
  res.json({ message: "Comentario eliminado correctamente" })
}

export const getContinueWatching = async (req: Request, res: Response) => {
  const items = await tvTrackingService.getContinueWatchingService(
    req.user!.user_id
  )
  res.json({ items })
}

export const getContinueWatchingByUsername = async (
  req: Request,
  res: Response
) => {
  const { username } = req.params as unknown as TVUsernameParamsDTO
  const items =
    await tvTrackingService.getContinueWatchingByUsernameService(username)
  res.json({ items })
}
