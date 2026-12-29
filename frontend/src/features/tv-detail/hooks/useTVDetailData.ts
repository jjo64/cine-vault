import { useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { fetchTVDetail } from "../../../services/tvDetailServices";
import { slugify } from "../utils";
import { useTVDetailStore } from "../store/useTVDetailStore";
import { fetchTVTracking } from "../../../services/tvTrackingServices";

function parseSlugId(slugOrId: string): string {
  return slugOrId.split("-")[0];
}

export function useTVDetailData(slugOrId: string | undefined) {
  const navigate = useNavigate();
  const numericId = useMemo(
    () => (slugOrId ? parseSlugId(slugOrId) : ""),
    [slugOrId],
  );

  const { setDetail, setLoading, setError, hydrateTracking, resetTracking } =
    useTVDetailStore();

  useEffect(() => {
    if (!numericId) return;
    let alive = true;
    setLoading(true);
    resetTracking();

    Promise.all([
      fetchTVDetail(numericId),
      fetchTVTracking(numericId).catch(() => null),
    ])
      .then(([data, tracking]) => {
        if (!alive) return;
        setDetail(data);
        if (tracking) {
          hydrateTracking(tracking);
        }
        if (slugOrId && !/[a-z]/.test(slugOrId) && data.name) {
          navigate(`/tv/${slugify(data.id, data.name)}`, { replace: true });
        }
      })
      .catch((err) => {
        if (alive) setError((err as Error).message || "Error");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [
    numericId,
    navigate,
    setDetail,
    setLoading,
    setError,
    hydrateTracking,
    resetTracking,
    slugOrId,
  ]);

  return { numericId };
}
