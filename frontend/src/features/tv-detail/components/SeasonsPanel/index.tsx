import { useState, useMemo } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ChevronDown, Play } from "lucide-react";
import { C, SANS, SERIF } from "../../constants";
import { type TVDetailApi } from "../../../../services/tvDetailServices";
import { SectionLabel } from "../shared/SectionLabel";
import SeasonTabs from "./SeasonsTabs";
import SeasonHeader from "./SeasonsHeader";
import EpisodeRow from "./EpisodeRow";
import {
  EpisodeActionsBar,
  EpisodeCommentsDrawer,
} from "./EpisodeFeedbackPanel";
import {
  useSeasonProgress,
  episodeKey,
} from "../../hooks/useWatchProgress";
import { useTVDetailStore } from "../../store/useTVDetailStore";
import { toggleTVEpisodeWatched } from "../../../../services/tvTrackingServices";
import { notify } from "../../../../lib/notify";
import { getStoredAccessToken } from "../../../../services/authServices";

const EPISODES_INITIAL = 6;

interface SeasonsPanelProps {
  detail: TVDetailApi;
  watchedIds: Set<string>;
  onToggleEpisode: (episodeKey: string) => void;
  isAuthenticated: boolean;
  viewerId?: number | null;
}

export default function SeasonsPanel({
  detail,
  watchedIds,
  onToggleEpisode,
  isAuthenticated,
  viewerId = null,
}: SeasonsPanelProps) {
  const seasons = useMemo(
    () =>
      (detail.season_details || [])
        .filter((s) => s.season_number > 0)
        .sort((a, b) => a.season_number - b.season_number),
    [detail.season_details],
  );
  const [activeSeason, setActiveSeason] = useState(
    seasons[0]?.season_number ?? 1,
  );
  const [showAll, setShowAll] = useState(false);
  const [expandedCommentsKey, setExpandedCommentsKey] = useState<string | null>(
    null,
  );

  const {
    setWatchedIds,
    favoriteBySeason,
    myEpisodeRatings,
    communityEpisodeRatings,
    episodeComments,
  } = useTVDetailStore();

  const season = seasons.find((s) => s.season_number === activeSeason);
  const episodes = season?.episodes || [];
  const visible = showAll ? episodes : episodes.slice(0, EPISODES_INITIAL);
  const hasMore = episodes.length > EPISODES_INITIAL && !showAll;

  const { watched, pct } = useSeasonProgress(
    watchedIds,
    activeSeason,
    episodes,
    season?.episode_count || 0,
  );

  const nextToWatch = (() => {
    if (watchedIds.size === 0) return null;
    for (const s of seasons) {
      const eps = (s.episodes || [])
        .slice()
        .sort((a, b) => (a.episode_number || 0) - (b.episode_number || 0));
      for (const ep of eps) {
        const epNum = ep.episode_number ?? 0;
        if (epNum <= 0) continue;
        if (!watchedIds.has(episodeKey(s.season_number, epNum))) {
          return {
            seasonNumber: s.season_number,
            episodeNumber: epNum,
            name: ep.name || `Episodio ${epNum}`,
          };
        }
      }
    }
    return null;
  })();

  const handleTabSelect = (seasonNumber: number) => {
    setActiveSeason(seasonNumber);
    setShowAll(false);
  };

  const handleToggle = async (episodeNumber: number) => {
    if (!isAuthenticated && !getStoredAccessToken()) {
      notify.unauthorized();
      window.dispatchEvent(
        new CustomEvent("open-auth-modal", { detail: { mode: "login" } }),
      );
      return;
    }
    const key = episodeKey(activeSeason, episodeNumber);
    onToggleEpisode(key);
    try {
      const res = await toggleTVEpisodeWatched(
        detail.id,
        activeSeason,
        episodeNumber,
      );
      setWatchedIds(new Set(res.watched_episodes));
      window.dispatchEvent(new CustomEvent("tv-progress-updated"));
    } catch (err) {
      onToggleEpisode(key);
      notify.error(
        err instanceof Error
          ? err.message
          : "No se pudo guardar el progreso del episodio",
      );
    }
  };

  if (seasons.length === 0) return null;

  return (
    <motion.section
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.8 }}
      style={{ marginBottom: 64 }}
    >
      <SectionLabel>Temporadas y episodios</SectionLabel>

      {nextToWatch && (
        <div
          style={{
            marginBottom: 20,
            padding: "14px 18px",
            background: "rgba(212,175,122,0.08)",
            border: "1px solid rgba(212,175,122,0.35)",
            borderLeft: `3px solid ${C.accent}`,
            borderRadius: 6,
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <div>
            <div
              style={{
                fontSize: 10,
                letterSpacing: "0.14em",
                textTransform: "uppercase",
                color: C.accent,
                fontFamily: SANS,
                marginBottom: 3,
              }}
            >
              Continuar viendo desde donde lo dejaste
            </div>
            <div style={{ fontSize: 15, color: C.text, fontFamily: SERIF }}>
              T{nextToWatch.seasonNumber} · E
              {String(nextToWatch.episodeNumber).padStart(2, "0")} —{" "}
              {nextToWatch.name}
            </div>
          </div>
          {activeSeason !== nextToWatch.seasonNumber && (
            <button
              type="button"
              onClick={() => {
                setActiveSeason(nextToWatch.seasonNumber);
                setShowAll(true);
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "7px 12px",
                borderRadius: 4,
                border: `1px solid ${C.accent}`,
                background: C.accent,
                color: "#0A0A0A",
                fontSize: 12,
                fontWeight: 600,
                fontFamily: SANS,
                cursor: "pointer",
              }}
            >
              <Play size={12} fill="#0A0A0A" />
              Ir a Temporada {nextToWatch.seasonNumber}
            </button>
          )}
        </div>
      )}

      <SeasonTabs
        seasons={seasons}
        activeSeason={activeSeason}
        onSelect={handleTabSelect}
      />

      <AnimatePresence mode="wait">
        <motion.div
          key={activeSeason}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.3 }}
        >
          {season && (
            <SeasonHeader season={season} watched={watched} pct={pct} />
          )}

          {!isAuthenticated && (
            <div
              style={{
                fontFamily: SANS,
                fontSize: 10,
                letterSpacing: "0.13em",
                textTransform: "uppercase",
                color: C.textMuted,
                marginBottom: 14,
              }}
            >
              Inicia sesión para marcar episodios como vistos, puntuar o comentar
            </div>
          )}

          <div>
            {visible.map((ep, idx) => {
              const epNum = ep.episode_number ?? idx + 1;
              const key = episodeKey(activeSeason, epNum);
              const isWatched = watchedIds.has(key);
              const isFavInSeason =
                favoriteBySeason[String(activeSeason)] === epNum;
              const comments = episodeComments[key] || [];
              const commentsOpen = expandedCommentsKey === key;

              return (
                <div key={ep.id || key} style={{ marginBottom: 8 }}>
                  <EpisodeRow
                    ep={ep}
                    watched={isWatched}
                    canToggle={isAuthenticated}
                    onToggle={() => handleToggle(epNum)}
                  />
                  <div style={{ paddingLeft: 4, paddingBottom: 8 }}>
                    <EpisodeActionsBar
                      tvId={detail.id}
                      seasonNumber={activeSeason}
                      episodeNumber={epNum}
                      isFavoriteInSeason={isFavInSeason}
                      myRating={myEpisodeRatings[key]}
                      communityRating={communityEpisodeRatings[key]}
                      comments={comments}
                      viewerId={viewerId}
                      commentsOpen={commentsOpen}
                      onToggleComments={() =>
                        setExpandedCommentsKey((prev) =>
                          prev === key ? null : key,
                        )
                      }
                    />
                    {commentsOpen && (
                      <EpisodeCommentsDrawer
                        tvId={detail.id}
                        seasonNumber={activeSeason}
                        episodeNumber={epNum}
                        episodeName={ep.name || `Episodio ${epNum}`}
                        comments={comments}
                        viewerId={viewerId}
                      />
                    )}
                  </div>
                </div>
              );
            })}
            {hasMore && (
              <button
                onClick={() => setShowAll(true)}
                style={{
                  marginTop: 16,
                  padding: "10px 0",
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  fontFamily: SANS,
                  fontSize: 11,
                  letterSpacing: "0.16em",
                  textTransform: "uppercase",
                  color: C.accent,
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                Ver más episodios <ChevronDown size={12} />
              </button>
            )}
          </div>
        </motion.div>
      </AnimatePresence>
    </motion.section>
  );
}
