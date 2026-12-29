import { useEffect, useState } from "react";
import type { FeedTab } from "../../types";

const TABS: FeedTab[] = ["Para ti", "Siguiendo"];

export function FeedNavbar({
  activeTab,
  onTab,
}: {
  activeTab: FeedTab;
  onTab: (t: FeedTab) => void;
}) {
  const [isMobile, setIsMobile] = useState(() => window.innerWidth <= 768);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const topOffset = isMobile ? 56 : 64;

  return (
    <div
      role="tablist"
      aria-label="Pestañas del feed"
      style={{
        position: "fixed",
        top: topOffset,
        left: 0,
        right: 0,
        zIndex: 900,
        height: 48,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: isMobile ? "0 12px" : "0 16px",
        background: "rgba(8,8,8,0.92)",
        backdropFilter: "blur(18px)",
        WebkitBackdropFilter: "blur(18px)",
        borderBottom: "1px solid rgba(255,255,255,0.08)",
      }}
    >
      <div
        style={{
          width: isMobile ? "100%" : "auto",
          maxWidth: 360,
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 6,
          border: "1px solid rgba(255,255,255,0.12)",
          background: "rgba(255,255,255,0.03)",
          padding: 4,
        }}
      >
        {TABS.map((tab) => (
          <button
            key={tab}
            role="tab"
            aria-selected={activeTab === tab}
            onClick={() => onTab(tab)}
            style={{
              padding: isMobile ? "7px 10px" : "6px 18px",
              background:
                activeTab === tab
                  ? "rgba(212,175,122,0.20)"
                  : "transparent",
              border:
                activeTab === tab
                  ? "1px solid rgba(212,175,122,0.46)"
                  : "1px solid transparent",
              cursor: "pointer",
              fontFamily: "var(--font-sans)",
              fontSize: 10,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              color:
                activeTab === tab
                  ? "var(--color-text)"
                  : "var(--color-text-soft)",
              transition: "all 0.2s",
            }}
          >
            {tab}
          </button>
        ))}
      </div>
    </div>
  );
}

