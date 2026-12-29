import type { TVDetailApi } from "../../services/tvDetailServices";
import type {
  EpisodeCommentItem,
  EpisodeRatingStats,
  TVTrackingResponse,
} from "../../services/tvTrackingServices";

export interface TVDetailState {
  detail: TVDetailApi | null;
  loading: boolean;
  error: string | null;
  watchedIds: Set<string>;
  favoriteBySeason: Record<string, number>;
  myEpisodeRatings: Record<string, number>;
  communityEpisodeRatings: Record<string, EpisodeRatingStats>;
  episodeComments: Record<string, EpisodeCommentItem[]>;
  trackingLoaded: boolean;

  // User Actions State (Portado de useUserActions si decidimos centralizarlo)
  userRating: number;
  isFavorite: boolean;
  inWatchlist: boolean;
  inDiary: boolean;
  reviews: any[];
  myReviewId: number | null;
}

export interface TVDetailActions {
  setDetail: (detail: TVDetailApi | null) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  setWatchedIds: (ids: Set<string>) => void;
  toggleEpisodeWatched: (episodeKey: string) => void;
  hydrateTracking: (data: TVTrackingResponse) => void;
  resetTracking: () => void;
  setSeasonFavorite: (seasonNumber: number, episodeNumber: number | null) => void;
  setEpisodeRatingState: (
    episodeKey: string,
    myRating: number,
    avgRating?: number,
    ratingsCount?: number,
  ) => void;
  addEpisodeCommentState: (
    episodeKey: string,
    comment: EpisodeCommentItem,
  ) => void;
  removeEpisodeCommentState: (episodeKey: string, commentId: number) => void;

  // User Actions (Placeholders para integración futura)
  setUserRating: (rating: number) => void;
  setIsFavorite: (isFav: boolean) => void;
  setInWatchlist: (inWL: boolean) => void;
  setInDiary: (inDiary: boolean) => void;
}
