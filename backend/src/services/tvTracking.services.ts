/**
 * @file tvTracking.services.ts
 * @description Servicios de negocio para el seguimiento de series episodio por episodio,
 * episodio favorito por temporada, calificaciones individuales, comentarios por capítulo
 * y cálculo de "Continuar viendo" usando metadatos de TMDB cacheados en Redis.
 */

import { prisma } from "../lib/prisma.js"
import { getCache, invalidateKeys, setCache } from "../lib/cache.js"
import { ForbiddenError, NotFoundError } from "../errors/AppErrors.js"
import { obtenerDetalleTVService } from "./unifiedSearch.services.js"
import pMap from "p-map"

const continueWatchingKey = (userId: number) => `tv:continue-watching:v1:${userId}`

export const makeEpisodeKey = (seasonNumber: number, episodeNumber: number) =>
  `${seasonNumber}:${episodeNumber}`

export type EpisodeCommentItem = {
  id: number
  user_id: number
  username: string
  avatar_url: string | null
  season_number: number
  episode_number: number
  content: string
  created_at: string
}

export type EpisodeRatingStats = {
  avg_rating: number
  ratings_count: number
}

export type TVTrackingResponse = {
  tmdb_tv_id: number
  watched_episodes: string[]
  favorite_by_season: Record<string, number>
  my_ratings: Record<string, number>
  community_ratings: Record<string, EpisodeRatingStats>
  comments_by_episode: Record<string, EpisodeCommentItem[]>
}

export type ContinueWatchingItem = {
  tmdb_id: number
  name: string
  poster_path: string | null
  backdrop_path: string | null
  watched_count: number
  total_episodes: number
  progress_pct: number
  last_watched_at: string
  last_episode: {
    season_number: number
    episode_number: number
    name?: string
  } | null
  next_episode: {
    season_number: number
    episode_number: number
    name: string
    still_path: string | null
    air_date: string | null
  }
}

let tvTablesReady = false
let ensureTvTablesPromise: Promise<void> | null = null

export const ensureTVTrackingTables = async (): Promise<void> => {
  if (tvTablesReady) return
  if (ensureTvTablesPromise) return ensureTvTablesPromise

  ensureTvTablesPromise = (async () => {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS \`tv_episode_progress\` (
        \`id\` INT NOT NULL AUTO_INCREMENT,
        \`user_id\` INT NOT NULL,
        \`tmdb_tv_id\` INT NOT NULL,
        \`season_number\` INT NOT NULL,
        \`episode_number\` INT NOT NULL,
        \`watched_at\` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`uniq_tv_ep_progress_user_ep\` (\`user_id\`, \`tmdb_tv_id\`, \`season_number\`, \`episode_number\`),
        INDEX \`idx_tv_ep_progress_user_watched\` (\`user_id\`, \`watched_at\`),
        INDEX \`idx_tv_ep_progress_user_tv\` (\`user_id\`, \`tmdb_tv_id\`),
        CONSTRAINT \`fk_tv_ep_progress_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `)
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS \`tv_season_favorites\` (
        \`id\` INT NOT NULL AUTO_INCREMENT,
        \`user_id\` INT NOT NULL,
        \`tmdb_tv_id\` INT NOT NULL,
        \`season_number\` INT NOT NULL,
        \`episode_number\` INT NOT NULL,
        \`updated_at\` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`uniq_tv_season_fav_user_season\` (\`user_id\`, \`tmdb_tv_id\`, \`season_number\`),
        INDEX \`idx_tv_season_fav_user_tv\` (\`user_id\`, \`tmdb_tv_id\`),
        CONSTRAINT \`fk_tv_season_fav_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `)
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS \`tv_episode_ratings\` (
        \`id\` INT NOT NULL AUTO_INCREMENT,
        \`user_id\` INT NOT NULL,
        \`tmdb_tv_id\` INT NOT NULL,
        \`season_number\` INT NOT NULL,
        \`episode_number\` INT NOT NULL,
        \`rating\` DECIMAL(2, 1) NOT NULL,
        \`updated_at\` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`uniq_tv_ep_rating_user_ep\` (\`user_id\`, \`tmdb_tv_id\`, \`season_number\`, \`episode_number\`),
        INDEX \`idx_tv_ep_rating_ep\` (\`tmdb_tv_id\`, \`season_number\`, \`episode_number\`),
        CONSTRAINT \`fk_tv_ep_rating_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `)
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS \`tv_episode_comments\` (
        \`id\` INT NOT NULL AUTO_INCREMENT,
        \`user_id\` INT NOT NULL,
        \`tmdb_tv_id\` INT NOT NULL,
        \`season_number\` INT NOT NULL,
        \`episode_number\` INT NOT NULL,
        \`content\` TEXT NOT NULL,
        \`created_at\` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        INDEX \`idx_tv_ep_comment_ep_created\` (\`tmdb_tv_id\`, \`season_number\`, \`episode_number\`, \`created_at\`),
        INDEX \`idx_tv_ep_comment_user_created\` (\`user_id\`, \`created_at\`),
        CONSTRAINT \`fk_tv_ep_comment_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `)
    tvTablesReady = true
  })().catch((err) => {
    ensureTvTablesPromise = null
    throw err
  })

  return ensureTvTablesPromise
}

export const getTVTrackingService = async (
  tmdbTvId: number,
  viewerUserId?: number
): Promise<TVTrackingResponse> => {
  await ensureTVTrackingTables()

  const [
    watchedRows,
    favoriteRows,
    ratingRows,
    commentRows,
  ] = await Promise.all([
    viewerUserId
      ? prisma.tv_episode_progress.findMany({
          where: { user_id: viewerUserId, tmdb_tv_id: tmdbTvId },
          select: { season_number: true, episode_number: true },
        })
      : Promise.resolve([]),
    viewerUserId
      ? prisma.tv_season_favorites.findMany({
          where: { user_id: viewerUserId, tmdb_tv_id: tmdbTvId },
          select: { season_number: true, episode_number: true },
        })
      : Promise.resolve([]),
    prisma.tv_episode_ratings.findMany({
      where: { tmdb_tv_id: tmdbTvId },
      select: {
        user_id: true,
        season_number: true,
        episode_number: true,
        rating: true,
      },
    }),
    prisma.tv_episode_comments.findMany({
      where: { tmdb_tv_id: tmdbTvId },
      orderBy: { created_at: "desc" },
      include: {
        users: {
          select: { id: true, username: true, avatar_url: true },
        },
      },
    }),
  ])

  const watched_episodes = watchedRows.map((row) =>
    makeEpisodeKey(row.season_number, row.episode_number)
  )

  const favorite_by_season: Record<string, number> = {}
  for (const fav of favoriteRows) {
    favorite_by_season[String(fav.season_number)] = fav.episode_number
  }

  const my_ratings: Record<string, number> = {}
  const statsMap = new Map<string, { sum: number; count: number }>()
  for (const row of ratingRows) {
    const key = makeEpisodeKey(row.season_number, row.episode_number)
    const numeric = Number(row.rating)
    if (!Number.isFinite(numeric)) continue

    const current = statsMap.get(key) || { sum: 0, count: 0 }
    current.sum += numeric
    current.count += 1
    statsMap.set(key, current)

    if (viewerUserId && row.user_id === viewerUserId) {
      my_ratings[key] = numeric
    }
  }

  const community_ratings: Record<string, EpisodeRatingStats> = {}
  for (const [key, entry] of statsMap.entries()) {
    community_ratings[key] = {
      avg_rating: Number((entry.sum / entry.count).toFixed(1)),
      ratings_count: entry.count,
    }
  }

  const comments_by_episode: Record<string, EpisodeCommentItem[]> = {}
  for (const row of commentRows) {
    const key = makeEpisodeKey(row.season_number, row.episode_number)
    if (!comments_by_episode[key]) {
      comments_by_episode[key] = []
    }
    comments_by_episode[key].push({
      id: row.id,
      user_id: row.user_id,
      username: row.users.username,
      avatar_url: row.users.avatar_url,
      season_number: row.season_number,
      episode_number: row.episode_number,
      content: row.content,
      created_at: row.created_at.toISOString(),
    })
  }

  return {
    tmdb_tv_id: tmdbTvId,
    watched_episodes,
    favorite_by_season,
    my_ratings,
    community_ratings,
    comments_by_episode,
  }
}

export const toggleEpisodeWatchedService = async (
  userId: number,
  tmdbTvId: number,
  seasonNumber: number,
  episodeNumber: number,
  explicitWatched?: boolean
) => {
  await ensureTVTrackingTables()
  const uniqueWhere = {
    user_id_tmdb_tv_id_season_number_episode_number: {
      user_id: userId,
      tmdb_tv_id: tmdbTvId,
      season_number: seasonNumber,
      episode_number: episodeNumber,
    },
  }

  const existing = await prisma.tv_episode_progress.findUnique({
    where: uniqueWhere,
    select: { id: true },
  })

  const shouldWatch =
    typeof explicitWatched === "boolean" ? explicitWatched : !existing

  if (shouldWatch && !existing) {
    await prisma.tv_episode_progress.create({
      data: {
        user_id: userId,
        tmdb_tv_id: tmdbTvId,
        season_number: seasonNumber,
        episode_number: episodeNumber,
      },
    })
  } else if (!shouldWatch && existing) {
    await prisma.tv_episode_progress.delete({
      where: uniqueWhere,
    })
  }

  await invalidateKeys([continueWatchingKey(userId)])

  const allWatched = await prisma.tv_episode_progress.findMany({
    where: { user_id: userId, tmdb_tv_id: tmdbTvId },
    select: { season_number: true, episode_number: true },
  })

  return {
    watched: shouldWatch,
    watched_episodes: allWatched.map((r) =>
      makeEpisodeKey(r.season_number, r.episode_number)
    ),
  }
}

export const toggleSeasonFavoriteEpisodeService = async (
  userId: number,
  tmdbTvId: number,
  seasonNumber: number,
  episodeNumber: number
) => {
  await ensureTVTrackingTables()
  const uniqueWhere = {
    user_id_tmdb_tv_id_season_number: {
      user_id: userId,
      tmdb_tv_id: tmdbTvId,
      season_number: seasonNumber,
    },
  }

  const existing = await prisma.tv_season_favorites.findUnique({
    where: uniqueWhere,
    select: { episode_number: true },
  })

  if (existing && existing.episode_number === episodeNumber) {
    await prisma.tv_season_favorites.delete({ where: uniqueWhere })
    return { season_number: seasonNumber, episode_number: null }
  }

  await prisma.tv_season_favorites.upsert({
    where: uniqueWhere,
    create: {
      user_id: userId,
      tmdb_tv_id: tmdbTvId,
      season_number: seasonNumber,
      episode_number: episodeNumber,
    },
    update: {
      episode_number: episodeNumber,
    },
  })

  return { season_number: seasonNumber, episode_number: episodeNumber }
}

export const rateEpisodeService = async (
  userId: number,
  tmdbTvId: number,
  seasonNumber: number,
  episodeNumber: number,
  rating: number
) => {
  await ensureTVTrackingTables()
  const uniqueWhere = {
    user_id_tmdb_tv_id_season_number_episode_number: {
      user_id: userId,
      tmdb_tv_id: tmdbTvId,
      season_number: seasonNumber,
      episode_number: episodeNumber,
    },
  }

  await prisma.tv_episode_ratings.upsert({
    where: uniqueWhere,
    create: {
      user_id: userId,
      tmdb_tv_id: tmdbTvId,
      season_number: seasonNumber,
      episode_number: episodeNumber,
      rating,
    },
    update: {
      rating,
    },
  })

  const stats = await prisma.tv_episode_ratings.aggregate({
    where: {
      tmdb_tv_id: tmdbTvId,
      season_number: seasonNumber,
      episode_number: episodeNumber,
    },
    _avg: { rating: true },
    _count: { id: true },
  })

  return {
    season_number: seasonNumber,
    episode_number: episodeNumber,
    rating,
    avg_rating: stats._avg.rating
      ? Number(Number(stats._avg.rating).toFixed(1))
      : rating,
    ratings_count: stats._count.id,
  }
}

export const addEpisodeCommentService = async (
  userId: number,
  tmdbTvId: number,
  seasonNumber: number,
  episodeNumber: number,
  content: string
): Promise<EpisodeCommentItem> => {
  await ensureTVTrackingTables()
  const created = await prisma.tv_episode_comments.create({
    data: {
      user_id: userId,
      tmdb_tv_id: tmdbTvId,
      season_number: seasonNumber,
      episode_number: episodeNumber,
      content,
    },
    include: {
      users: {
        select: { id: true, username: true, avatar_url: true },
      },
    },
  })

  return {
    id: created.id,
    user_id: created.user_id,
    username: created.users.username,
    avatar_url: created.users.avatar_url,
    season_number: created.season_number,
    episode_number: created.episode_number,
    content: created.content,
    created_at: created.created_at.toISOString(),
  }
}

export const deleteEpisodeCommentService = async (
  userId: number,
  commentId: number
) => {
  await ensureTVTrackingTables()
  const existing = await prisma.tv_episode_comments.findUnique({
    where: { id: commentId },
    select: { id: true, user_id: true },
  })

  if (!existing) {
    throw new NotFoundError("Comentario no encontrado")
  }
  if (existing.user_id !== userId) {
    throw new ForbiddenError("No tienes permiso para eliminar este comentario")
  }

  await prisma.tv_episode_comments.delete({ where: { id: commentId } })
}

export const getContinueWatchingService = async (
  userId: number,
  limit = 8
): Promise<ContinueWatchingItem[]> => {
  await ensureTVTrackingTables()
  const cacheKey = continueWatchingKey(userId)
  const cached = await getCache<ContinueWatchingItem[]>(cacheKey)
  if (cached) return cached.slice(0, limit)

  const rows = await prisma.tv_episode_progress.findMany({
    where: { user_id: userId },
    orderBy: { watched_at: "desc" },
    select: {
      tmdb_tv_id: true,
      season_number: true,
      episode_number: true,
      watched_at: true,
    },
  })

  if (rows.length === 0) return []

  const bySeries = new Map<
    number,
    {
      watchedKeys: Set<string>
      lastWatchedAt: Date
      lastEpisode: { season_number: number; episode_number: number }
    }
  >()

  for (const row of rows) {
    let bucket = bySeries.get(row.tmdb_tv_id)
    if (!bucket) {
      bucket = {
        watchedKeys: new Set<string>(),
        lastWatchedAt: row.watched_at,
        lastEpisode: {
          season_number: row.season_number,
          episode_number: row.episode_number,
        },
      }
      bySeries.set(row.tmdb_tv_id, bucket)
    }
    bucket.watchedKeys.add(makeEpisodeKey(row.season_number, row.episode_number))
  }

  const candidateIds = Array.from(bySeries.keys()).slice(0, 12)

  const resolved: Array<ContinueWatchingItem | null> = await pMap(
    candidateIds,
    async (tvId: number): Promise<ContinueWatchingItem | null> => {
      const state = bySeries.get(tvId)!
      try {
        const detail: any = await obtenerDetalleTVService(String(tvId))
        const seasons = (
          Array.isArray(detail?.season_details) ? detail.season_details : []
        )
          .filter((s: any) => Number(s?.season_number) > 0)
          .sort(
            (a: any, b: any) =>
              Number(a.season_number) - Number(b.season_number)
          )

        const orderedEpisodes: Array<{
          season_number: number
          episode_number: number
          name: string
          still_path: string | null
          air_date: string | null
        }> = []

        for (const s of seasons) {
          const sNum = Number(s.season_number)
          const eps = (Array.isArray(s.episodes) ? s.episodes : [])
            .slice()
            .sort(
              (a: any, b: any) =>
                Number(a.episode_number || 0) - Number(b.episode_number || 0)
            )
          for (const ep of eps) {
            const epNum = Number(ep?.episode_number || 0)
            if (epNum <= 0) continue
            orderedEpisodes.push({
              season_number: sNum,
              episode_number: epNum,
              name: ep?.name || `Episodio ${epNum}`,
              still_path: ep?.still_path || null,
              air_date: ep?.air_date || null,
            })
          }
        }

        const totalEpisodes =
          orderedEpisodes.length || Number(detail?.number_of_episodes || 0)
        if (totalEpisodes === 0 || orderedEpisodes.length === 0) return null

        let watchedCount = 0
        let lastWatchedIdx = -1
        for (let i = 0; i < orderedEpisodes.length; i++) {
          const ep = orderedEpisodes[i]
          if (
            state.watchedKeys.has(
              makeEpisodeKey(ep.season_number, ep.episode_number)
            )
          ) {
            watchedCount += 1
            if (
              ep.season_number === state.lastEpisode.season_number &&
              ep.episode_number === state.lastEpisode.episode_number
            ) {
              lastWatchedIdx = i
            }
          }
        }

        // Si ya completó todos los episodios emitidos, no aparece en "Continuar viendo"
        if (watchedCount >= orderedEpisodes.length) return null

        // Prioriza el primer episodio no visto posterior al último reproducido; si llegó al final, toma el primer hueco no visto
        let nextEpisode = orderedEpisodes
          .slice(Math.max(0, lastWatchedIdx + 1))
          .find(
            (ep) =>
              !state.watchedKeys.has(
                makeEpisodeKey(ep.season_number, ep.episode_number)
              )
          )
        if (!nextEpisode) {
          nextEpisode = orderedEpisodes.find(
            (ep) =>
              !state.watchedKeys.has(
                makeEpisodeKey(ep.season_number, ep.episode_number)
              )
          )
        }
        if (!nextEpisode) return null

        const lastMeta =
          orderedEpisodes.find(
            (ep) =>
              ep.season_number === state.lastEpisode.season_number &&
              ep.episode_number === state.lastEpisode.episode_number
          ) || null

        return {
          tmdb_id: tvId,
          name: detail?.name || detail?.original_name || "Serie",
          poster_path: detail?.poster_path || null,
          backdrop_path: detail?.backdrop_path || null,
          watched_count: watchedCount,
          total_episodes: totalEpisodes,
          progress_pct: Math.min(
            100,
            Math.round((watchedCount / totalEpisodes) * 100)
          ),
          last_watched_at: state.lastWatchedAt.toISOString(),
          last_episode: lastMeta
            ? {
                season_number: lastMeta.season_number,
                episode_number: lastMeta.episode_number,
                name: lastMeta.name,
              }
            : state.lastEpisode,
          next_episode: nextEpisode,
        }
      } catch {
        return null
      }
    },
    { concurrency: 3 }
  )

  const items = resolved.filter((item: ContinueWatchingItem | null): item is ContinueWatchingItem =>
    Boolean(item)
  )
  await setCache(cacheKey, items, 300)
  return items.slice(0, limit)
}

export const getContinueWatchingByUsernameService = async (
  username: string,
  limit = 8
): Promise<ContinueWatchingItem[]> => {
  const user = await prisma.users.findUnique({
    where: { username },
    select: { id: true },
  })
  if (!user) throw new NotFoundError("Usuario no encontrado")
  return getContinueWatchingService(user.id, limit)
}
