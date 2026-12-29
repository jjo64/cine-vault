import { C, SERIF, SANS, TMDB_POSTER, tmdbImg } from "../../constants";
import { type TVDetailApi } from "../../../../services/tvDetailServices";

type Season = NonNullable<TVDetailApi["season_details"]>[number];

function formatYear(d?: string) {
  return d ? d.slice(0, 4) : "—";
}

function Img({ src, alt, style }: React.ImgHTMLAttributes<HTMLImageElement>) {
  return <img src={src || ""} alt={alt} style={style} />;
}

interface SeasonHeaderProps {
  season: Season;
  watched: number;
  pct: number;
}

export default function SeasonHeader({
  season,
  watched,
  pct,
}: SeasonHeaderProps) {
  const totalEpisodes = season.episodes?.length || season.episode_count || 0;
  const computedPct =
    totalEpisodes > 0
      ? Math.min(100, Math.round((watched / totalEpisodes) * 100))
      : pct;

  return (
    <div className="tv-season-header">
      <div className="tv-season-header-poster">
        <Img
          src={tmdbImg(season.poster_path, TMDB_POSTER)}
          alt={season.name}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            filter: "saturate(0.5) brightness(0.75)",
          }}
        />
      </div>

      <div className="tv-season-header-title">
        <span style={{ fontFamily: SERIF, fontSize: 22, color: C.text }}>
          {season.name}
        </span>
        {season.air_date && (
          <span style={{ fontSize: 10, color: C.textSoft, fontFamily: SANS }}>
            {formatYear(season.air_date)}
          </span>
        )}
      </div>

      {season.overview && (
        <div className="tv-season-header-overview">{season.overview}</div>
      )}

      <div className="tv-season-header-progress">
        <div
          style={{
            flex: 1,
            minWidth: 96,
            maxWidth: 200,
            height: 3,
            background: C.border,
            borderRadius: 2,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              height: "100%",
              width: `${computedPct}%`,
              background: C.accent,
              borderRadius: 2,
              transition: "width 0.35s ease",
            }}
          />
        </div>
        <span style={{ fontSize: 11, color: C.textSoft, fontFamily: SANS }}>
          {watched}/{totalEpisodes} vistos ({computedPct}%)
        </span>
      </div>
    </div>
  );
}
