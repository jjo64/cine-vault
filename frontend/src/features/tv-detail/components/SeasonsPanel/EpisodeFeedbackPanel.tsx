import { useState } from "react";
import { Award, MessageSquare, Send, Star, Trash2 } from "lucide-react";
import { C, SANS, SERIF } from "../../constants";
import type {
  EpisodeCommentItem,
  EpisodeRatingStats,
} from "../../../../services/tvTrackingServices";
import {
  addTVEpisodeComment,
  deleteTVEpisodeComment,
  rateTVEpisode,
  toggleTVSeasonFavoriteEpisode,
} from "../../../../services/tvTrackingServices";
import { useTVDetailStore } from "../../store/useTVDetailStore";
import { episodeKey } from "../../hooks/useWatchProgress";
import { notify } from "../../../../lib/notify";
import { getStoredAccessToken } from "../../../../services/authServices";

interface EpisodeActionsBarProps {
  tvId: number;
  seasonNumber: number;
  episodeNumber: number;
  isFavoriteInSeason: boolean;
  myRating?: number;
  communityRating?: EpisodeRatingStats;
  comments: EpisodeCommentItem[];
  viewerId: number | null;
  commentsOpen: boolean;
  onToggleComments: () => void;
}

const STAR_VALUES = [1, 2, 3, 4, 5];

function requireLoginPrompt() {
  notify.unauthorized();
  window.dispatchEvent(
    new CustomEvent("open-auth-modal", { detail: { mode: "login" } }),
  );
}

export function EpisodeActionsBar({
  tvId,
  seasonNumber,
  episodeNumber,
  isFavoriteInSeason,
  myRating,
  communityRating,
  comments,
  commentsOpen,
  onToggleComments,
}: EpisodeActionsBarProps) {
  const { setSeasonFavorite, setEpisodeRatingState, favoriteBySeason } =
    useTVDetailStore();
  const [busyFav, setBusyFav] = useState(false);
  const [busyRate, setBusyRate] = useState(false);
  const [hoverRating, setHoverRating] = useState<number | null>(null);

  const key = episodeKey(seasonNumber, episodeNumber);

  const handleToggleFavorite = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!getStoredAccessToken()) {
      requireLoginPrompt();
      return;
    }
    if (busyFav) return;
    setBusyFav(true);
    const prevFav = favoriteBySeason[String(seasonNumber)] ?? null;
    const optimistic = isFavoriteInSeason ? null : episodeNumber;
    setSeasonFavorite(seasonNumber, optimistic);
    try {
      const res = await toggleTVSeasonFavoriteEpisode(
        tvId,
        seasonNumber,
        episodeNumber,
      );
      setSeasonFavorite(seasonNumber, res.episode_number);
      notify.success(
        res.episode_number
          ? `E${String(episodeNumber).padStart(2, "0")} marcado como favorito de T${seasonNumber}`
          : `Favorito de T${seasonNumber} quitado`,
      );
    } catch (err) {
      setSeasonFavorite(seasonNumber, prevFav);
      notify.error(
        err instanceof Error ? err.message : "No se pudo actualizar favorito",
      );
    } finally {
      setBusyFav(false);
    }
  };

  const handleRate = async (value: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!getStoredAccessToken()) {
      requireLoginPrompt();
      return;
    }
    if (busyRate) return;
    setBusyRate(true);
    try {
      const res = await rateTVEpisode(tvId, seasonNumber, episodeNumber, value);
      setEpisodeRatingState(key, res.rating, res.avg_rating, res.ratings_count);
      notify.success(`Puntuación guardada: ${res.rating} ★`);
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "No se pudo guardar la puntuación",
      );
    } finally {
      setBusyRate(false);
    }
  };

  const displayRating = hoverRating ?? myRating ?? 0;

  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 10,
        marginTop: 8,
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Favorite of the season */}
      <button
        type="button"
        onClick={handleToggleFavorite}
        disabled={busyFav}
        title="Marcar como capítulo favorito de esta temporada"
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 5,
          padding: "4px 9px",
          borderRadius: 4,
          border: `1px solid ${isFavoriteInSeason ? C.accent : C.border}`,
          background: isFavoriteInSeason ? "rgba(212,175,122,0.14)" : "transparent",
          color: isFavoriteInSeason ? C.accent : C.textSoft,
          fontSize: 11,
          fontFamily: SANS,
          cursor: "pointer",
          transition: "all 0.2s",
        }}
      >
        <Award size={12} fill={isFavoriteInSeason ? C.accent : "none"} />
        {isFavoriteInSeason ? "Favorito T" + seasonNumber : "Favorito"}
      </button>

      {/* Episode personal star rating (supports 0.5 clicks via left/right half) */}
      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 2,
          padding: "3px 8px",
          borderRadius: 4,
          border: `1px solid ${myRating ? "rgba(212,175,122,0.35)" : C.border}`,
          background: "rgba(255,255,255,0.02)",
        }}
        onMouseLeave={() => setHoverRating(null)}
        title="Puntuar capítulo (clic izquierdo = media estrella, derecho = entera)"
      >
        {STAR_VALUES.map((star) => {
          const halfVal = star - 0.5;
          const isFull = displayRating >= star;
          const isHalf = !isFull && displayRating >= halfVal;
          return (
            <span
              key={star}
              style={{
                position: "relative",
                display: "inline-flex",
                width: 14,
                height: 14,
                cursor: "pointer",
              }}
            >
              <Star
                size={13}
                strokeWidth={1.6}
                color={isFull || isHalf ? C.accent : C.textMuted}
                fill={isFull ? C.accent : isHalf ? "rgba(212,175,122,0.45)" : "none"}
              />
              <button
                type="button"
                aria-label={`Puntuar ${halfVal} estrellas`}
                onMouseEnter={() => setHoverRating(halfVal)}
                onClick={(e) => handleRate(halfVal, e)}
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  width: "50%",
                  height: "100%",
                  opacity: 0,
                  cursor: "pointer",
                }}
              />
              <button
                type="button"
                aria-label={`Puntuar ${star} estrellas`}
                onMouseEnter={() => setHoverRating(star)}
                onClick={(e) => handleRate(star, e)}
                style={{
                  position: "absolute",
                  right: 0,
                  top: 0,
                  width: "50%",
                  height: "100%",
                  opacity: 0,
                  cursor: "pointer",
                }}
              />
            </span>
          );
        })}
        <span
          style={{
            marginLeft: 5,
            fontSize: 10,
            color: myRating ? C.accent : C.textMuted,
            fontFamily: SANS,
          }}
        >
          {myRating ? `${myRating.toFixed(1)}` : "Puntuar"}
        </span>
        {communityRating && communityRating.ratings_count > 0 && (
          <span
            style={{
              marginLeft: 4,
              paddingLeft: 5,
              borderLeft: `1px solid ${C.border}`,
              fontSize: 10,
              color: C.textSoft,
              fontFamily: SANS,
            }}
          >
            Comunidad {communityRating.avg_rating.toFixed(1)} ({communityRating.ratings_count})
          </span>
        )}
      </div>

      {/* Individual episode comments button */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleComments();
        }}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 5,
          padding: "4px 9px",
          borderRadius: 4,
          border: `1px solid ${commentsOpen ? C.accent : C.border}`,
          background: commentsOpen ? "rgba(212,175,122,0.12)" : "transparent",
          color: commentsOpen ? C.accent : C.textSoft,
          fontSize: 11,
          fontFamily: SANS,
          cursor: "pointer",
        }}
      >
        <MessageSquare size={12} />
        {comments.length > 0 ? `${comments.length} comentarios` : "Comentar"}
      </button>
    </div>
  );
}

interface EpisodeCommentsDrawerProps {
  tvId: number;
  seasonNumber: number;
  episodeNumber: number;
  episodeName: string;
  comments: EpisodeCommentItem[];
  viewerId: number | null;
}

export function EpisodeCommentsDrawer({
  tvId,
  seasonNumber,
  episodeNumber,
  episodeName,
  comments,
  viewerId,
}: EpisodeCommentsDrawerProps) {
  const { addEpisodeCommentState, removeEpisodeCommentState } =
    useTVDetailStore();
  const [text, setText] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const key = episodeKey(seasonNumber, episodeNumber);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!getStoredAccessToken()) {
      requireLoginPrompt();
      return;
    }
    const clean = text.trim();
    if (!clean || submitting) return;
    setSubmitting(true);
    try {
      const created = await addTVEpisodeComment(
        tvId,
        seasonNumber,
        episodeNumber,
        clean,
      );
      addEpisodeCommentState(key, created);
      setText("");
      notify.success("Comentario publicado");
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "No se pudo publicar el comentario",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (commentId: number) => {
    try {
      await deleteTVEpisodeComment(commentId);
      removeEpisodeCommentState(key, commentId);
      notify.success("Comentario eliminado");
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "No se pudo eliminar el comentario",
      );
    }
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      style={{
        marginTop: 10,
        padding: "12px 14px",
        background: "rgba(10,10,10,0.85)",
        border: `1px solid ${C.border}`,
        borderRadius: 6,
      }}
    >
      <div
        style={{
          fontSize: 11,
          color: C.textSoft,
          fontFamily: SANS,
          marginBottom: 8,
          display: "flex",
          justifyContent: "space-between",
        }}
      >
        <span>
          Comentarios de{" "}
          <strong style={{ color: C.text, fontWeight: 600 }}>
            T{seasonNumber}·E{String(episodeNumber).padStart(2, "0")} — {episodeName}
          </strong>
        </span>
      </div>

      <form
        onSubmit={handleSubmit}
        style={{ display: "flex", gap: 8, marginBottom: comments.length ? 12 : 0 }}
      >
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Deja tu opinión sobre este episodio (sin spoilers o avisando)..."
          maxLength={1500}
          style={{
            flex: 1,
            background: C.surface,
            border: `1px solid ${C.border}`,
            borderRadius: 4,
            padding: "8px 10px",
            color: C.text,
            fontSize: 12,
            fontFamily: SANS,
            outline: "none",
          }}
        />
        <button
          type="submit"
          disabled={submitting || !text.trim()}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 5,
            padding: "8px 12px",
            borderRadius: 4,
            border: "none",
            background: C.accent,
            color: "#0A0A0A",
            fontWeight: 600,
            fontSize: 12,
            fontFamily: SANS,
            cursor: submitting || !text.trim() ? "not-allowed" : "pointer",
            opacity: submitting || !text.trim() ? 0.55 : 1,
          }}
        >
          <Send size={12} />
          Enviar
        </button>
      </form>

      {comments.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {comments.map((c) => (
            <div
              key={c.id}
              style={{
                padding: "8px 10px",
                background: C.surface,
                border: `1px solid ${C.border}`,
                borderRadius: 4,
                display: "flex",
                justifyContent: "space-between",
                gap: 10,
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: 11,
                    color: C.accent,
                    fontFamily: SERIF,
                    marginBottom: 2,
                  }}
                >
                  @{c.username}{" "}
                  <span style={{ color: C.textMuted, fontFamily: SANS, fontSize: 10 }}>
                    · {new Date(c.created_at).toLocaleDateString("es-ES")}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: C.textSoft, fontFamily: SANS, lineHeight: 1.5 }}>
                  {c.content}
                </div>
              </div>
              {viewerId === c.user_id && (
                <button
                  type="button"
                  onClick={() => handleDelete(c.id)}
                  title="Eliminar comentario"
                  style={{
                    background: "transparent",
                    border: "none",
                    color: C.textMuted,
                    cursor: "pointer",
                    alignSelf: "flex-start",
                  }}
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
