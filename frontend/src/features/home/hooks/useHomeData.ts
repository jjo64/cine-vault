import { useState, useEffect, useRef, useCallback } from "react";
import { authorizedJson } from "../../../services/authServices";
import { fetchMovieMetaCached } from "../../../lib/metaCache";
import {
  fetchContinueWatching,
  type ContinueWatchingItem,
} from "../../../services/tvTrackingServices";
import type {
  DiaryEntry,
  WatchlistEntry,
  ReviewEntry,
  VaultEntry,
  MentirasRanking,
  UserListSummary,
  MovieMeta,
  FollowingActivityItem,
  FollowingReviewItem,
  ZoneId,
} from "../types";
import { toPoster, normalizeRating, relativeLabel } from "../utils";

export const useHomeData = (username: string, activeZone: ZoneId = "entrada") => {
  const [loading, setLoading] = useState(true);
  const [loadingSala, setLoadingSala] = useState(false);
  const [loadingVitrina, setLoadingVitrina] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [diary, setDiary] = useState<DiaryEntry[]>([]);
  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>([]);
  const [reviews, setReviews] = useState<ReviewEntry[]>([]);
  const [vault, setVault] = useState<VaultEntry[]>([]);
  const [publicLists, setPublicLists] = useState<any[]>([]);
  const [followingActivity, setFollowingActivity] = useState<FollowingActivityItem[]>([]);
  const [followingReviews, setFollowingReviews] = useState<FollowingReviewItem[]>([]);
  const [directors, setDirectors] = useState<any[]>([]);
  const [arcos, setArcos] = useState<any[]>([]);
  const [forYouMovies, setForYouMovies] = useState<any[]>([]);
  const [tonightMovie, setTonightMovie] = useState<MovieMeta | null>(null);
  const [continueWatching, setContinueWatching] = useState<ContinueWatchingItem[]>([]);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);

  const refreshContinueWatching = useCallback(async () => {
    const items = await fetchContinueWatching();
    setContinueWatching(items);
  }, []);

  useEffect(() => {
    const handler = () => {
      refreshContinueWatching();
    };
    window.addEventListener("tv-progress-updated", handler);
    return () => window.removeEventListener("tv-progress-updated", handler);
  }, [refreshContinueWatching]);

  const loadedZonesRef = useRef<{ user: string; sala: boolean; vitrina: boolean }>({
    user: "",
    sala: false,
    vitrina: false,
  });

  // Reset lazy flags when username changes
  useEffect(() => {
    if (loadedZonesRef.current.user !== username) {
      loadedZonesRef.current = { user: username, sala: false, vitrina: false };
    }
  }, [username]);

  // Core Entrada + GreetingBar load (zero waterfall)
  useEffect(() => {
    let isMounted = true;

    const fetchEntrada = async () => {
      try {
        setLoading(true);
        setError(null);

        const [
          diaryRes,
          watchlistRes,
          reviewsRes,
          activityRes,
          onboardingRes,
          tonightRes,
          forYouRes,
          continueRes,
        ] = await Promise.allSettled([
          authorizedJson<any>("/api/diary"),
          authorizedJson<WatchlistEntry[]>("/api/watchlist"),
          authorizedJson<ReviewEntry[]>("/api/reviews"),
          authorizedJson<any>("/api/activity/feed"),
          authorizedJson<any>("/api/recommendations/onboarding/status"),
          authorizedJson<any>("/api/recommendations/tonight"),
          authorizedJson<any>("/api/recommendations/for-you"),
          fetchContinueWatching(),
        ]);

        if (!isMounted) return;

        if (diaryRes.status === "fulfilled") setDiary(diaryRes.value?.diary || []);
        if (watchlistRes.status === "fulfilled") setWatchlist(watchlistRes.value || []);
        if (reviewsRes.status === "fulfilled") setReviews(reviewsRes.value || []);
        if (onboardingRes.status === "fulfilled") {
          setNeedsOnboarding(onboardingRes.value?.needs_onboarding || false);
        }
        if (continueRes.status === "fulfilled") {
          setContinueWatching(continueRes.value || []);
        }

        if (tonightRes.status === "fulfilled" && tonightRes.value) {
          const m = tonightRes.value.media || tonightRes.value;
          setTonightMovie({
            movieId: m.id,
            tmdbId: m.id,
            title: m.title || m.name || "Sugerencia",
            posterUrl: toPoster(m.poster_path),
            backdropUrl: m.backdrop_path
              ? `https://image.tmdb.org/t/p/w1280${m.backdrop_path}`
              : `https://image.tmdb.org/t/p/w1280${m.poster_path}`,
            year: m.year || (m.release_date ? new Date(m.release_date).getFullYear() : null),
            director: m.director || "CineVault Engine",
            duration: "Calculada",
            genres: m.genres?.map((g: any) => g.name) || ["Esta noche", "Descubrimiento"],
            synopsis: m.overview || m.reason || "Recomendación especial calculada para ti esta noche.",
            points: 40,
            mediaType: m.media_type || "movie",
          });
        }

        if (forYouRes.status === "fulfilled") {
          const rawItems = forYouRes.value?.items || [];
          const mediaItems = rawItems.filter((i: any) => i.type === "media" && !i.media?.director);

          const directorsMap: Record<number, string> = {};
          await Promise.all(
            mediaItems.slice(0, 8).map(async (i: any) => {
              try {
                const meta = await fetchMovieMetaCached(
                  i.media.id,
                  i.media.media_type === "tv" ? "tv" : "movie",
                );
                if (meta?.director && meta.director !== "Desconocido") {
                  directorsMap[i.media.id] = meta.director;
                }
              } catch {
                // ignore
              }
            }),
          );

          setForYouMovies(
            rawItems.map((i: any) => {
              if (i.type === "media") {
                return {
                  id: i.media.id,
                  tmdb_id: i.media.id,
                  title: i.media.title || i.media.name,
                  poster_path: i.media.poster_path,
                  mediaType: i.media.media_type || "movie",
                  director:
                    i.media.director ||
                    directorsMap[i.media.id] ||
                    i.media.reason ||
                    "Autor sugerido",
                };
              }
              if (i.type === "review") {
                return {
                  id: i.media.id,
                  tmdb_id: i.media.tmdb_id,
                  title: i.media.title || "Reseña",
                  poster_path: i.media.poster_path,
                  mediaType: i.media.media_type || "movie",
                  director: i.user?.username
                    ? `@${i.user.username}`
                    : "Comunidad",
                };
              }
              return {
                ...i,
                title: i.title || i.name,
                tmdb_id: i.tmdb_id || i.id,
                mediaType: i.mediaType || i.media_type || "movie",
                director: i.director || i.reason || "Autor sugerido",
              };
            }),
          );
        }

        if (activityRes.status === "fulfilled" && activityRes.value) {
          const items: any[] = activityRes.value.items || [];
          const reviewItems = items.filter((i) => i.type === "review_published" || i.review);
          const activityItems = items.filter((i) => i.type !== "review_published");

          setFollowingActivity(
            activityItems.map((a: any) => ({
              user: a.user?.username || "Usuario",
              username: a.user?.username || "",
              avatar: (a.user?.username || "U")[0].toUpperCase(),
              film: a.movie?.title || "Pelicula",
              movieId: a.movie?.id || a.movie_id,
              tmdbId: a.movie?.tmdb_id,
              mediaType: a.movie?.media_type || a.media_type || "movie",
              rating: normalizeRating(a.review?.rating || a.rating),
              time: relativeLabel(a.created_at),
              posterUrl: toPoster(a.movie?.poster_path),
            })),
          );

          setFollowingReviews(
            reviewItems.map((r: any) => ({
              id: r.review?.id || r.id,
              user: r.user?.username || "Usuario",
              username: r.user?.username || "",
              avatar: (r.user?.username || "U")[0].toUpperCase(),
              film: r.movie?.title || "Película",
              movieId: r.movie?.id || r.movie_id,
              tmdbId: r.movie?.tmdb_id,
              mediaType: r.movie?.media_type || r.media_type || "movie",
              rating: normalizeRating(r.review?.rating || r.rating),
              text: r.review?.content || r.content || "",
              likes: r.review?.likes_count || r.likes_count || 0,
              posterUrl: toPoster(r.movie?.poster_path),
              createdAt: r.created_at || r.review?.created_at,
            })),
          );
        }
      } catch (err: any) {
        if (isMounted) setError(err.message || "Error al cargar datos");
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchEntrada();
    return () => {
      isMounted = false;
    };
  }, [username]);

  // Lazy load Sala zone data
  useEffect(() => {
    if (activeZone !== "sala" || loadedZonesRef.current.sala) return;
    let isMounted = true;

    const fetchSala = async () => {
      setLoadingSala(true);
      try {
        const vaultData = await authorizedJson<VaultEntry[]>("/api/vault");
        if (!isMounted) return;
        setVault(Array.isArray(vaultData) ? vaultData : []);
        loadedZonesRef.current.sala = true;
      } catch {
        // Keep empty vault fallback
      } finally {
        if (isMounted) setLoadingSala(false);
      }
    };

    fetchSala();
    return () => {
      isMounted = false;
    };
  }, [activeZone, username]);

  // Lazy load Vitrina zone data
  useEffect(() => {
    if (activeZone !== "vitrina" || loadedZonesRef.current.vitrina) return;
    let isMounted = true;

    const fetchVitrina = async () => {
      setLoadingVitrina(true);
      try {
        const [publicListsRes, directorsRes, arcosRes] = await Promise.allSettled([
          authorizedJson<any>("/api/lists/public"),
          authorizedJson<any>("/api/recommendations/directors"),
          authorizedJson<any[]>("/api/arcos"),
        ]);

        if (!isMounted) return;
        if (publicListsRes.status === "fulfilled") {
          setPublicLists(publicListsRes.value?.items || []);
        }
        if (directorsRes.status === "fulfilled") {
          setDirectors(directorsRes.value?.items || []);
        }
        if (arcosRes.status === "fulfilled") {
          setArcos(Array.isArray(arcosRes.value) ? arcosRes.value : []);
        }
        loadedZonesRef.current.vitrina = true;
      } finally {
        if (isMounted) setLoadingVitrina(false);
      }
    };

    fetchVitrina();
    return () => {
      isMounted = false;
    };
  }, [activeZone, username]);

  return {
    loading,
    loadingSala,
    loadingVitrina,
    error,
    diary,
    watchlist,
    reviews,
    vault,
    publicLists,
    followingActivity,
    followingReviews,
    directors,
    arcos,
    forYouMovies,
    tonightMovie,
    continueWatching,
    refreshContinueWatching,
    needsOnboarding,
    setNeedsOnboarding,
    setFollowingReviews,
  };
};
