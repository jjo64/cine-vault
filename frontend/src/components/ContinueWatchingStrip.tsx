import { useState } from "react";
import { Check, Play, Tv } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { createSlug } from "../utils/stringUtils";
import {
  toggleTVEpisodeWatched,
  type ContinueWatchingItem,
} from "../services/tvTrackingServices";
import { notify } from "../lib/notify";

interface ContinueWatchingStripProps {
  items: ContinueWatchingItem[];
  canQuickAdvance?: boolean;
  onRefresh?: () => void;
  title?: string;
}

export function ContinueWatchingStrip({
  items,
  canQuickAdvance = false,
  onRefresh,
  title = "Continuar viendo",
}: ContinueWatchingStripProps) {
  const navigate = useNavigate();
  const [busyTvId, setBusyTvId] = useState<number | null>(null);

  if (!items || items.length === 0) return null;

  const handleMarkNext = async (
    e: React.MouseEvent,
    item: ContinueWatchingItem,
  ) => {
    e.stopPropagation();
    if (busyTvId === item.tmdb_id) return;
    setBusyTvId(item.tmdb_id);
    try {
      await toggleTVEpisodeWatched(
        item.tmdb_id,
        item.next_episode.season_number,
        item.next_episode.episode_number,
        true,
      );
      notify.success(
        `Marcado visto: ${item.name} T${item.next_episode.season_number}·E${String(
          item.next_episode.episode_number,
        ).padStart(2, "0")}`,
      );
      window.dispatchEvent(new CustomEvent("tv-progress-updated"));
      onRefresh?.();
    } catch (err) {
      notify.error(
        err instanceof Error
          ? err.message
          : "No se pudo actualizar el progreso",
      );
    } finally {
      setBusyTvId(null);
    }
  };

  return (
    <section style={{ marginBottom: 42 }}>
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: 12,
          marginBottom: 14,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Tv size={15} color="#D4AF7A" />
          <h3
            style={{
              margin: 0,
              fontFamily: "'Cormorant Garamond', Georgia, serif",
              fontSize: 22,
              fontWeight: 500,
              color: "#F5EFE6",
              letterSpacing: "0.01em",
            }}
          >
            {title}
          </h3>
          <span
            style={{
              fontFamily: "'Syne', sans-serif",
              fontSize: 12,
              color: "#8E8A82",
            }}
          >
            — Retoma desde donde lo dejaste
          </span>
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(255px, 1fr))",
          gap: 14,
        }}
      >
        {items.map((item) => {
          const thumb = item.next_episode.still_path
            ? `https://image.tmdb.org/t/p/w500${item.next_episode.still_path}`
            : item.backdrop_path
              ? `https://image.tmdb.org/t/p/w500${item.backdrop_path}`
              : item.poster_path
                ? `https://image.tmdb.org/t/p/w500${item.poster_path}`
                : "";
          const epTag = `T${item.next_episode.season_number} · E${String(
            item.next_episode.episode_number,
          ).padStart(2, "0")}`;

          return (
            <div
              key={item.tmdb_id}
              role="button"
              tabIndex={0}
              onClick={() =>
                navigate(`/tv/${item.tmdb_id}-${createSlug(item.name)}`)
              }
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  navigate(`/tv/${item.tmdb_id}-${createSlug(item.name)}`);
                }
              }}
              style={{
                background: "#111111",
                border: "1px solid rgba(255,255,255,0.09)",
                borderRadius: 8,
                overflow: "hidden",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                transition: "border-color 0.2s, transform 0.2s",
              }}
            >
              <div
                style={{
                  position: "relative",
                  aspectRatio: "16/9",
                  background: "#191919",
                  overflow: "hidden",
                }}
              >
                {thumb && (
                  <img
                    src={thumb}
                    alt={`${item.name} ${epTag}`}
                    loading="lazy"
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      display: "block",
                    }}
                  />
                )}
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    background:
                      "linear-gradient(to top, rgba(10,10,10,0.92) 8%, rgba(10,10,10,0.25) 60%, transparent)",
                  }}
                />
                <span
                  style={{
                    position: "absolute",
                    top: 10,
                    left: 10,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "3px 8px",
                    borderRadius: 4,
                    background: "rgba(10,10,10,0.82)",
                    border: "1px solid rgba(212,175,122,0.5)",
                    color: "#D4AF7A",
                    fontSize: 10,
                    fontWeight: 600,
                    letterSpacing: "0.08em",
                    fontFamily: "'Syne', sans-serif",
                  }}
                >
                  <Play size={10} fill="#D4AF7A" />
                  {epTag}
                </span>

                <span
                  style={{
                    position: "absolute",
                    bottom: 8,
                    right: 10,
                    color: "#E4DEC9",
                    fontSize: 11,
                    fontFamily: "'Syne', sans-serif",
                  }}
                >
                  {item.watched_count}/{item.total_episodes} caps ·{" "}
                  {item.progress_pct}%
                </span>
              </div>

              <div
                style={{
                  padding: "12px 14px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                  flex: 1,
                }}
              >
                <div
                  style={{
                    height: 3,
                    width: "100%",
                    background: "rgba(255,255,255,0.1)",
                    borderRadius: 2,
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      height: "100%",
                      width: `${item.progress_pct}%`,
                      background: "#D4AF7A",
                      transition: "width 0.35s ease",
                    }}
                  />
                </div>

                <div>
                  <div
                    style={{
                      fontFamily: "'Cormorant Garamond', Georgia, serif",
                      fontSize: 18,
                      fontWeight: 600,
                      color: "#F5EFE6",
                      lineHeight: 1.2,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {item.name}
                  </div>
                  <div
                    style={{
                      marginTop: 3,
                      fontFamily: "'Syne', sans-serif",
                      fontSize: 12,
                      color: "#A1A1A1",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    Falta ver: {item.next_episode.name}
                  </div>
                </div>

                {canQuickAdvance && (
                  <button
                    type="button"
                    onClick={(e) => handleMarkNext(e, item)}
                    disabled={busyTvId === item.tmdb_id}
                    style={{
                      marginTop: "auto",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                      padding: "6px 10px",
                      borderRadius: 4,
                      border: "1px solid rgba(212,175,122,0.4)",
                      background: "rgba(212,175,122,0.08)",
                      color: "#D4AF7A",
                      fontFamily: "'Syne', sans-serif",
                      fontSize: 11,
                      cursor:
                        busyTvId === item.tmdb_id ? "wait" : "pointer",
                    }}
                  >
                    <Check size={12} />
                    {busyTvId === item.tmdb_id
                      ? "Guardando..."
                      : `Marcar visto ${epTag}`}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
