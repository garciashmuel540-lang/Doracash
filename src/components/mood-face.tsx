import { cn } from "@/lib/cn";

export type MoodFaceState = "happy" | "choking" | "over" | "sad";

const MOOD_LABELS: Record<MoodFaceState, string> = {
  happy: "Estado alegre",
  choking: "Al límite del presupuesto",
  over: "Presupuesto excedido",
  sad: "Ahorros bajaron",
};

const MOOD_COLORS: Record<MoodFaceState, { stroke: string; fill: string; detail: string }> = {
  happy: { stroke: "#34d399", fill: "rgba(52, 211, 153, 0.14)", detail: "#34d399" },
  choking: { stroke: "#a855f7", fill: "rgba(168, 85, 247, 0.18)", detail: "#c084fc" },
  over: { stroke: "#ff5c7a", fill: "rgba(255, 92, 122, 0.16)", detail: "#ff5c7a" },
  sad: { stroke: "#60a5fa", fill: "rgba(96, 165, 250, 0.14)", detail: "#94a3b8" },
};

export function MoodFace({
  mood,
  size = 28,
  className,
}: {
  mood: MoodFaceState;
  size?: number;
  className?: string;
}) {
  const palette = MOOD_COLORS[mood];

  return (
    <span
      className={cn("mood-face inline-flex shrink-0 items-center justify-center", className)}
      data-mood={mood}
      role="img"
      aria-label={MOOD_LABELS[mood]}
      style={{ width: size, height: size }}
    >
      <svg
        viewBox="0 0 36 36"
        width={size}
        height={size}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="overflow-visible"
        aria-hidden="true"
      >
        <circle
          cx="18"
          cy="18"
          r="15"
          fill={palette.fill}
          stroke={palette.stroke}
          strokeWidth="2.2"
        />

        {mood === "happy" && (
          <>
            <g className="mood-eye-blink">
              <circle cx="12.5" cy="14.5" r="1.9" fill={palette.detail} />
              <circle cx="23.5" cy="14.5" r="1.9" fill={palette.detail} />
            </g>
            <path
              d="M11.5 21.2C13.2 24.4 22.8 24.4 24.5 21.2"
              stroke={palette.stroke}
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </>
        )}

        {mood === "choking" && (
          <>
            <circle cx="12.2" cy="13.8" r="2.9" stroke={palette.stroke} strokeWidth="1.8" fill="none" />
            <circle cx="23.8" cy="13.8" r="2.9" stroke={palette.stroke} strokeWidth="1.8" fill="none" />
            <circle cx="12.2" cy="13.8" r="1.1" fill={palette.detail} />
            <circle cx="23.8" cy="13.8" r="1.1" fill={palette.detail} />
            <ellipse
              className="mood-mouth-gasp"
              cx="18"
              cy="23"
              rx="3.8"
              ry="3.1"
              fill={palette.detail}
              fillOpacity="0.28"
              stroke={palette.stroke}
              strokeWidth="1.8"
            />
            <path
              className="mood-sweat-drop"
              d="M27.6 10.2C27.6 10.2 29.8 13.4 29.8 14.9C29.8 16.1 28.8 17 27.6 17C26.4 17 25.4 16.1 25.4 14.9C25.4 13.4 27.6 10.2 27.6 10.2Z"
              fill="#38bdf8"
            />
          </>
        )}

        {mood === "over" && (
          <>
            <path d="M9.8 11.4L14.5 13.2" stroke={palette.stroke} strokeWidth="2" strokeLinecap="round" />
            <path d="M26.2 11.4L21.5 13.2" stroke={palette.stroke} strokeWidth="2" strokeLinecap="round" />
            <circle cx="12.5" cy="15.8" r="1.8" fill={palette.detail} />
            <circle cx="23.5" cy="15.8" r="1.8" fill={palette.detail} />
            <path
              d="M11.8 24.4C13.6 21.8 22.4 21.8 24.2 24.4"
              stroke={palette.stroke}
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </>
        )}

        {mood === "sad" && (
          <>
            <path d="M10.2 13.2L14.4 11.6" stroke={palette.detail} strokeWidth="1.8" strokeLinecap="round" />
            <path d="M25.8 13.2L21.6 11.6" stroke={palette.detail} strokeWidth="1.8" strokeLinecap="round" />
            <circle cx="12.5" cy="16.2" r="1.8" fill={palette.stroke} />
            <circle cx="23.5" cy="16.2" r="1.8" fill={palette.stroke} />
            <path
              d="M12.2 24.6C14 21.6 22 21.6 23.8 24.6"
              stroke={palette.stroke}
              strokeWidth="2.1"
              strokeLinecap="round"
            />
            <path
              className="mood-tear-drop"
              d="M23.5 18.4C23.5 18.4 25.1 20.9 25.1 22C25.1 22.9 24.4 23.6 23.5 23.6C22.6 23.6 21.9 22.9 21.9 22C21.9 20.9 23.5 18.4 23.5 18.4Z"
              fill="#60a5fa"
            />
          </>
        )}
      </svg>
    </span>
  );
}
