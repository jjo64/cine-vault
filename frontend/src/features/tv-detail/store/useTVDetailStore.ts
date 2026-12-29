import { create } from "zustand";
import type { TVDetailActions, TVDetailState } from "../types";

export const useTVDetailStore = create<TVDetailState & TVDetailActions>(
  (set) => ({
    detail: null,
    loading: false,
    error: null,
    watchedIds: new Set<string>(),
    favoriteBySeason: {},
    myEpisodeRatings: {},
    communityEpisodeRatings: {},
    episodeComments: {},
    trackingLoaded: false,

    userRating: 0,
    isFavorite: false,
    inWatchlist: false,
    inDiary: false,
    reviews: [],
    myReviewId: null,

    setDetail: (detail) => set({ detail }),
    setLoading: (loading) => set({ loading }),
    setError: (error) => set({ error }),
    setWatchedIds: (watchedIds) => set({ watchedIds: new Set(watchedIds) }),

    toggleEpisodeWatched: (episodeKey) =>
      set((state) => {
        const next = new Set(state.watchedIds);
        if (next.has(episodeKey)) next.delete(episodeKey);
        else next.add(episodeKey);
        return { watchedIds: next };
      }),

    hydrateTracking: (data) =>
      set({
        watchedIds: new Set(data.watched_episodes || []),
        favoriteBySeason: data.favorite_by_season || {},
        myEpisodeRatings: data.my_ratings || {},
        communityEpisodeRatings: data.community_ratings || {},
        episodeComments: data.comments_by_episode || {},
        trackingLoaded: true,
      }),

    resetTracking: () =>
      set({
        watchedIds: new Set<string>(),
        favoriteBySeason: {},
        myEpisodeRatings: {},
        communityEpisodeRatings: {},
        episodeComments: {},
        trackingLoaded: false,
      }),

    setSeasonFavorite: (seasonNumber, episodeNumber) =>
      set((state) => {
        const next = { ...state.favoriteBySeason };
        const key = String(seasonNumber);
        if (episodeNumber === null) {
          delete next[key];
        } else {
          next[key] = episodeNumber;
        }
        return { favoriteBySeason: next };
      }),

    setEpisodeRatingState: (episodeKey, myRating, avgRating, ratingsCount) =>
      set((state) => {
        const nextCommunity = { ...state.communityEpisodeRatings };
        if (typeof avgRating === "number" && typeof ratingsCount === "number") {
          nextCommunity[episodeKey] = {
            avg_rating: avgRating,
            ratings_count: ratingsCount,
          };
        }
        return {
          myEpisodeRatings: {
            ...state.myEpisodeRatings,
            [episodeKey]: myRating,
          },
          communityEpisodeRatings: nextCommunity,
        };
      }),

    addEpisodeCommentState: (episodeKey, comment) =>
      set((state) => ({
        episodeComments: {
          ...state.episodeComments,
          [episodeKey]: [
            comment,
            ...(state.episodeComments[episodeKey] || []),
          ],
        },
      })),

    removeEpisodeCommentState: (episodeKey, commentId) =>
      set((state) => ({
        episodeComments: {
          ...state.episodeComments,
          [episodeKey]: (state.episodeComments[episodeKey] || []).filter(
            (c) => c.id !== commentId,
          ),
        },
      })),

    setUserRating: (userRating) => set({ userRating }),
    setIsFavorite: (isFavorite) => set({ isFavorite }),
    setInWatchlist: (inWatchlist) => set({ inWatchlist }),
    setInDiary: (inDiary) => set({ inDiary }),
  }),
);
