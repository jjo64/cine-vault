import { API_URL } from "./apiConfig";

export type CachedMovieMeta = {
  tmdbId: number;
  mediaType: "movie" | "tv";
  title: string;
  year: number | null;
  director: string;
  posterPath: string | null;
  runtimeMinutes: number | null;
  primaryGenre: string | null;
};

export type CachedUserSummary = {
  id: number;
  username: string;
  avatar_url?: string | null;
};

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

const MOVIE_CACHE_TTL_MS = 15 * 60 * 1000;
const MOVIE_NULL_TTL_MS = 10 * 60 * 1000;
const USER_CACHE_TTL_MS = 2 * 60 * 1000;
const STORAGE_PREFIX = "cv_meta_v1:";

const movieMemCache = new Map<string, CacheEntry<CachedMovieMeta | null>>();
const movieInFlight = new Map<string, Promise<CachedMovieMeta | null>>();

const userMemCache = new Map<number, CacheEntry<CachedUserSummary | null>>();
const userInFlight = new Map<number, Promise<CachedUserSummary | null>>();

const readSessionCache = <T>(key: string): CacheEntry<T> | null => {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (!parsed || typeof parsed.expiresAt !== "number") return null;
    if (Date.now() > parsed.expiresAt) {
      window.sessionStorage.removeItem(`${STORAGE_PREFIX}${key}`);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
};

const writeSessionCache = <T>(key: string, entry: CacheEntry<T>) => {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      `${STORAGE_PREFIX}${key}`,
      JSON.stringify(entry),
    );
  } catch {
    // Ignorar errores de cuota de sessionStorage
  }
};

export async function fetchMovieMetaCached(
  tmdbId: number,
  mediaType: "movie" | "tv" = "movie",
): Promise<CachedMovieMeta | null> {
  const key = `${mediaType}:${tmdbId}`;

  const memHit = movieMemCache.get(key);
  if (memHit && Date.now() <= memHit.expiresAt) {
    return memHit.value;
  }

  const sessionHit = readSessionCache<CachedMovieMeta | null>(`m:${key}`);
  if (sessionHit) {
    movieMemCache.set(key, sessionHit);
    return sessionHit.value;
  }

  const pending = movieInFlight.get(key);
  if (pending) return pending;

  const task = (async (): Promise<CachedMovieMeta | null> => {
    try {
      const endpoint =
        mediaType === "tv"
          ? `${API_URL}/api/search/tv/${tmdbId}`
          : `${API_URL}/api/movies/${tmdbId}`;

      const res = await fetch(endpoint);
      if (!res.ok) {
        if (res.status === 404 || res.status === 400) {
          const missEntry: CacheEntry<null> = {
            value: null,
            expiresAt: Date.now() + MOVIE_NULL_TTL_MS,
          };
          movieMemCache.set(key, missEntry);
          writeSessionCache(`m:${key}`, missEntry);
        }
        return null;
      }

      const data = await res.json();
      const creditsCrew = Array.isArray(data.credits?.crew)
        ? data.credits.crew
        : [];
      const creatorName = data.created_by?.[0]?.name;
      const director =
        mediaType === "tv"
          ? creatorName ||
            creditsCrew.find(
              (person: { job?: string; name?: string }) =>
                person.job === "Director" || person.job === "Creator",
            )?.name ||
            "Desconocido"
          : creditsCrew.find(
              (person: { job?: string; name?: string }) =>
                person.job === "Director",
            )?.name || "Desconocido";

      const dateStr =
        mediaType === "tv" ? data.first_air_date : data.release_date;
      const yearNum = dateStr ? Number(String(dateStr).split("-")[0]) : NaN;

      const meta: CachedMovieMeta = {
        tmdbId,
        mediaType,
        title: data.title || data.name || `Título ${tmdbId}`,
        year: Number.isFinite(yearNum) ? yearNum : null,
        director,
        posterPath: data.poster_path ?? null,
        runtimeMinutes:
          mediaType === "tv"
            ? Array.isArray(data.episode_run_time) &&
              typeof data.episode_run_time[0] === "number"
              ? data.episode_run_time[0]
              : null
            : typeof data.runtime === "number"
              ? data.runtime
              : null,
        primaryGenre:
          Array.isArray(data.genres) && data.genres.length > 0
            ? (data.genres[0]?.name ?? null)
            : null,
      };

      const entry: CacheEntry<CachedMovieMeta> = {
        value: meta,
        expiresAt: Date.now() + MOVIE_CACHE_TTL_MS,
      };
      movieMemCache.set(key, entry);
      writeSessionCache(`m:${key}`, entry);
      return meta;
    } catch {
      return null;
    } finally {
      movieInFlight.delete(key);
    }
  })();

  movieInFlight.set(key, task);
  return task;
}

export async function fetchUserCached(
  userId: number,
): Promise<CachedUserSummary | null> {
  const memHit = userMemCache.get(userId);
  if (memHit && Date.now() <= memHit.expiresAt) {
    return memHit.value;
  }

  const sessionHit = readSessionCache<CachedUserSummary | null>(`u:${userId}`);
  if (sessionHit) {
    userMemCache.set(userId, sessionHit);
    return sessionHit.value;
  }

  const pending = userInFlight.get(userId);
  if (pending) return pending;

  const task = (async (): Promise<CachedUserSummary | null> => {
    try {
      const res = await fetch(`${API_URL}/api/users/${userId}`);
      if (!res.ok) return null;
      const data = (await res.json()) as CachedUserSummary;
      const summary: CachedUserSummary = {
        id: data.id ?? userId,
        username: data.username || `Usuario ${userId}`,
        avatar_url: data.avatar_url ?? null,
      };
      const entry: CacheEntry<CachedUserSummary> = {
        value: summary,
        expiresAt: Date.now() + USER_CACHE_TTL_MS,
      };
      userMemCache.set(userId, entry);
      writeSessionCache(`u:${userId}`, entry);
      return summary;
    } catch {
      return null;
    } finally {
      userInFlight.delete(userId);
    }
  })();

  userInFlight.set(userId, task);
  return task;
}
