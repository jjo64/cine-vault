import React from "react";
import { motion } from "motion/react";
import { TonightFilm } from "./TonightFilm";
import { ForYouCarousel } from "./ForYouCarousel";
import { FastFeed } from "./FastFeed";
import { ContinueWatchingStrip } from "../../../../../components/ContinueWatchingStrip";
import type { ContinueWatchingItem } from "../../../../../services/tvTrackingServices";
import type { MovieMeta, DiaryEntry } from "../../../types";

interface EntradaZoneProps {
  loading?: boolean;
  tonightFilm: MovieMeta | null;
  forYouMovies: any[];
  continueWatching?: ContinueWatchingItem[];
  onRefreshContinueWatching?: () => void;
  diary: DiaryEntry[];
  followingReviews: any[];
  likedFeedIds: Set<number>;
  likeBusyIds: Set<number>;
  handleToggleFeedLike: (id: number) => void;
  watchedTonight: boolean;
  setWatchedTonight: React.Dispatch<React.SetStateAction<boolean>>;
}

export const EntradaZone: React.FC<EntradaZoneProps> = ({
  loading = false,
  tonightFilm,
  forYouMovies,
  continueWatching = [],
  onRefreshContinueWatching,
  diary,
  followingReviews,
  likedFeedIds,
  likeBusyIds,
  handleToggleFeedLike,
  watchedTonight,
  setWatchedTonight,
}) => {
  if (loading && !tonightFilm && forYouMovies.length === 0 && followingReviews.length === 0) {
    return (
      <div aria-busy="true" aria-label="Cargando recomendaciones">
        <div
          style={{
            height: 280,
            background: "linear-gradient(90deg, #101010 25%, #171717 50%, #101010 75%)",
            border: "1px solid rgba(255,255,255,0.08)",
            borderLeft: "3px solid rgba(212,175,122,0.5)",
            marginBottom: 48,
          }}
        />
        <div style={{ display: "flex", gap: 12, overflow: "hidden", marginBottom: 48 }}>
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              style={{
                width: 130,
                aspectRatio: "2/3",
                flexShrink: 0,
                background: "#121212",
                border: "1px solid rgba(255,255,255,0.06)",
              }}
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <motion.div
      key="entrada"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.4 }}
    >
      <TonightFilm 
        tonightFilm={tonightFilm} 
        watchedTonight={watchedTonight} 
        setWatchedTonight={setWatchedTonight} 
      />
      <ContinueWatchingStrip
        items={continueWatching}
        canQuickAdvance={true}
        onRefresh={onRefreshContinueWatching}
      />
      <ForYouCarousel 
        forYouMovies={forYouMovies} 
        lastMovieTitle={diary[0]?.movie_info?.title} 
      />
      <FastFeed 
        followingReviews={followingReviews}
        likedFeedIds={likedFeedIds}
        likeBusyIds={likeBusyIds}
        handleToggleFeedLike={handleToggleFeedLike}
      />
    </motion.div>
  );
};
