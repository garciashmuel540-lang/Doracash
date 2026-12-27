import { useId } from "react";
import { cn } from "@/lib/cn";

export type MoodFaceState = "happy" | "choking" | "over" | "sad";

const MOOD_LABELS: Record<MoodFaceState, string> = {
  happy: "Estado alegre",
  choking: "Al límite del presupuesto",
  over: "Presupuesto excedido",
  sad: "Ahorros bajaron",
};

const PALETTES: Record<
  MoodFaceState,
  { highlight: string; mid: string; edge: string; shadow: string; blush: string; stroke: string }
> = {
  happy: {
    highlight: "#fff380",
    mid: "#facc15",
    edge: "#ca8a04",
    shadow: "#713f12",
    blush: "#fb7185",
    stroke: "#a16207",
  },
  choking: {
    highlight: "#e9d5ff",
    mid: "#a855f7",
    edge: "#6b21a8",
    shadow: "#2e1065",
    blush: "#f472b6",
    stroke: "#581c87",
  },
  over: {
    highlight: "#fda4af",
    mid: "#e11d48",
    edge: "#9f1239",
    shadow: "#4c0519",
    blush: "#fb7185",
    stroke: "#881337",
  },
  sad: {
    highlight: "#bfdbfe",
    mid: "#3b82f6",
    edge: "#1e40af",
    shadow: "#172554",
    blush: "#60a5fa",
    stroke: "#1e3a8a",
  },
};

export function MoodFace({
  mood,
  size = 44,
  className,
}: {
  mood: MoodFaceState;
  size?: number;
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const faceGradId = `mf-face-${uid}`;
  const glossGradId = `mf-gloss-${uid}`;
  const blushGradId = `mf-blush-${uid}`;
  const dropGradId = `mf-drop-${uid}`;
  const shadowGradId = `mf-shadow-${uid}`;
  const mouthGradId = `mf-mouth-${uid}`;
  const steamGradId = `mf-steam-${uid}`;
  const p = PALETTES[mood];

  return (
    <span
      className={cn("mood-emoji mood-face", className)}
      data-mood={mood}
      role="img"
      aria-label={MOOD_LABELS[mood]}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <svg
        className="mf-svg"
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id={faceGradId} cx="35%" cy="28%" r="72%" fx="32%" fy="24%">
            <stop offset="0%" stopColor={p.highlight} />
            <stop offset="48%" stopColor={p.mid} />
            <stop offset="100%" stopColor={p.edge} />
          </radialGradient>

          <radialGradient id={glossGradId} cx="50%" cy="25%" r="65%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.88" />
            <stop offset="55%" stopColor="#ffffff" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>

          <radialGradient id={blushGradId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={p.blush} stopOpacity={mood === "happy" ? "0.62" : "0.35"} />
            <stop offset="100%" stopColor={p.blush} stopOpacity="0" />
          </radialGradient>

          <radialGradient id={dropGradId} cx="32%" cy="28%" r="75%">
            <stop offset="0%" stopColor="#e0f2fe" />
            <stop offset="40%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#0284c7" />
          </radialGradient>

          <radialGradient id={shadowGradId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={p.shadow} stopOpacity="0.34" />
            <stop offset="100%" stopColor={p.shadow} stopOpacity="0" />
          </radialGradient>

          <radialGradient id={mouthGradId} cx="50%" cy="35%" r="70%">
            <stop offset="0%" stopColor="#4c0519" />
            <stop offset="100%" stopColor="#1e1b4b" />
          </radialGradient>

          <radialGradient id={steamGradId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
            <stop offset="65%" stopColor="#fecdd3" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#fda4af" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Sombra sutil debajo de la cabeza */}
        <ellipse cx="32" cy="57.5" rx="18" ry="4" fill={`url(#${shadowGradId})`} />

        {/* Vapor / humo para estado over */}
        {mood === "over" && (
          <g className="mf-steam">
            <circle cx="25" cy="9" r="3.4" fill={`url(#${steamGradId})`} />
            <circle cx="32" cy="6.5" r="4.1" fill={`url(#${steamGradId})`} />
            <circle cx="39" cy="9.5" r="3.1" fill={`url(#${steamGradId})`} />
          </g>
        )}

        <g className="mf-head">
          {/* Esfera 3D principal */}
          <circle cx="32" cy="33" r="24" fill={`url(#${faceGradId})`} />
          {/* Rim shadow inferior para dar volumen */}
          <circle
            cx="32"
            cy="33"
            r="23.2"
            stroke={p.stroke}
            strokeOpacity="0.24"
            strokeWidth="1.6"
          />

          {/* Brillo especular superior blanco curvo */}
          <path
            d="M17.5 23.5C20.5 14.5 29.8 11.2 38.8 13.6C42.5 14.6 44.8 16.7 45.6 18.8C41.2 15.8 34.4 14.8 27.6 16.8C22.4 18.4 19.2 21.1 17.5 23.5Z"
            fill={`url(#${glossGradId})`}
          />
          <ellipse
            cx="24.5"
            cy="19"
            rx="5.5"
            ry="2.6"
            transform="rotate(-24 24.5 19)"
            fill="#ffffff"
            fillOpacity="0.45"
          />

          {/* Rubor suave en las mejillas */}
          <ellipse cx="17.5" cy="37.5" rx="6.2" ry="3.8" fill={`url(#${blushGradId})`} />
          <ellipse cx="46.5" cy="37.5" rx="6.2" ry="3.8" fill={`url(#${blushGradId})`} />

          {/* Cejas */}
          {mood === "happy" && (
            <>
              <path
                className="mf-brow-l"
                d="M17.5 23.5C20.2 20.6 24.5 20.4 27 22.3"
                stroke="#064e3b"
                strokeWidth="2.9"
                strokeLinecap="round"
              />
              <path
                className="mf-brow-r"
                d="M37 22.3C39.5 20.4 43.8 20.6 46.5 23.5"
                stroke="#064e3b"
                strokeWidth="2.9"
                strokeLinecap="round"
              />
            </>
          )}

          {mood === "choking" && (
            <>
              <path
                className="mf-brow-l"
                d="M17 24.5C19.8 22 23.4 20.6 26.8 19.8"
                stroke="#2e1065"
                strokeWidth="2.9"
                strokeLinecap="round"
              />
              <path
                className="mf-brow-r"
                d="M37.2 19.8C40.6 20.6 44.2 22 47 24.5"
                stroke="#2e1065"
                strokeWidth="2.9"
                strokeLinecap="round"
              />
            </>
          )}

          {mood === "over" && (
            <>
              <path
                className="mf-brow-l"
                d="M16.8 20.2C20.5 21.8 24.2 23.8 27.6 25.4"
                stroke="#4c0519"
                strokeWidth="3.3"
                strokeLinecap="round"
              />
              <path
                className="mf-brow-r"
                d="M47.2 20.2C43.5 21.8 39.8 23.8 36.4 25.4"
                stroke="#4c0519"
                strokeWidth="3.3"
                strokeLinecap="round"
              />
            </>
          )}

          {mood === "sad" && (
            <>
              <path
                className="mf-brow-l"
                d="M17.2 25.2C20 24.4 23.4 22.8 26.8 20.6"
                stroke="#172554"
                strokeWidth="2.8"
                strokeLinecap="round"
              />
              <path
                className="mf-brow-r"
                d="M46.8 25.2C44 24.4 40.6 22.8 37.2 20.6"
                stroke="#172554"
                strokeWidth="2.8"
                strokeLinecap="round"
              />
            </>
          )}

          {/* Ojos y pupilas */}
          {mood === "happy" && (
            <>
              <g className="mf-eye-l">
                <ellipse cx="22.8" cy="30.8" rx="5.1" ry="5.5" fill="#ffffff" />
                <g className="mf-pupil-l">
                  <circle cx="23.2" cy="31.2" r="2.9" fill="#064e3b" />
                  <circle cx="22.1" cy="29.9" r="1.25" fill="#ffffff" />
                  <circle cx="24.3" cy="32.2" r="0.55" fill="#a7f3d0" />
                </g>
              </g>
              <g className="mf-eye-r">
                <ellipse cx="41.2" cy="30.8" rx="5.1" ry="5.5" fill="#ffffff" />
                <g className="mf-pupil-r">
                  <circle cx="40.8" cy="31.2" r="2.9" fill="#064e3b" />
                  <circle cx="39.7" cy="29.9" r="1.25" fill="#ffffff" />
                  <circle cx="41.9" cy="32.2" r="0.55" fill="#a7f3d0" />
                </g>
              </g>
            </>
          )}

          {mood === "choking" && (
            <>
              <g className="mf-eye-l">
                <ellipse cx="22.5" cy="31.2" rx="6.3" ry="6.7" fill="#ffffff" />
                <g className="mf-pupil-l">
                  <circle cx="22.5" cy="31.4" r="2.8" fill="#2e1065" />
                  <circle cx="21.5" cy="30.2" r="1.15" fill="#ffffff" />
                </g>
              </g>
              <g className="mf-eye-r">
                <ellipse cx="41.5" cy="31.2" rx="6.3" ry="6.7" fill="#ffffff" />
                <g className="mf-pupil-r">
                  <circle cx="41.5" cy="31.4" r="2.8" fill="#2e1065" />
                  <circle cx="40.5" cy="30.2" r="1.15" fill="#ffffff" />
                </g>
              </g>
            </>
          )}

          {mood === "over" && (
            <>
              <g className="mf-eye-l">
                <ellipse cx="22.2" cy="31" rx="6.6" ry="7" fill="#ffffff" />
                <g className="mf-pupil-l">
                  <circle cx="22.2" cy="31" r="2.1" fill="#4c0519" />
                  <circle cx="21.4" cy="30.1" r="0.9" fill="#ffffff" />
                </g>
              </g>
              <g className="mf-eye-r">
                <ellipse cx="41.8" cy="31" rx="6.6" ry="7" fill="#ffffff" />
                <g className="mf-pupil-r">
                  <circle cx="41.8" cy="31" r="2.1" fill="#4c0519" />
                  <circle cx="41" cy="30.1" r="0.9" fill="#ffffff" />
                </g>
              </g>
            </>
          )}

          {mood === "sad" && (
            <>
              <g className="mf-eye-l">
                <ellipse cx="22.8" cy="31.8" rx="5.1" ry="4.7" fill="#ffffff" />
                <g className="mf-pupil-l">
                  <circle cx="22.8" cy="32.4" r="2.9" fill="#172554" />
                  <circle cx="21.6" cy="31.1" r="1.35" fill="#ffffff" />
                  <circle cx="24" cy="33.5" r="0.7" fill="#bae6fd" />
                </g>
              </g>
              <g className="mf-eye-r">
                <ellipse cx="41.2" cy="31.8" rx="5.1" ry="4.7" fill="#ffffff" />
                <g className="mf-pupil-r">
                  <circle cx="41.2" cy="32.4" r="2.9" fill="#172554" />
                  <circle cx="40" cy="31.1" r="1.35" fill="#ffffff" />
                  <circle cx="42.4" cy="33.5" r="0.7" fill="#bae6fd" />
                </g>
              </g>
            </>
          )}

          {/* Boca */}
          {mood === "happy" && (
            <g className="mf-mouth">
              <path
                d="M21 39.2C23.4 48.2 40.6 48.2 43 39.2C43.3 38 42.3 37.3 41.2 37.6C35.8 39.1 28.2 39.1 22.8 37.6C21.7 37.3 20.7 38 21 39.2Z"
                fill={`url(#${mouthGradId})`}
              />
              {/* Dientes superiores */}
              <path
                d="M23.2 38.6C28.3 39.8 35.7 39.8 40.8 38.6C40.1 40.8 36.8 41.8 32 41.8C27.2 41.8 23.9 40.8 23.2 38.6Z"
                fill="#ffffff"
              />
              {/* Lengua */}
              <path
                d="M26.6 44.5C28.2 42.9 35.8 42.9 37.4 44.5C35.2 46.8 28.8 46.8 26.6 44.5Z"
                fill="#fb7185"
              />
            </g>
          )}

          {mood === "choking" && (
            <g className="mf-mouth">
              <ellipse cx="32" cy="44.8" rx="6.8" ry="5.1" fill={`url(#${mouthGradId})`} />
              <ellipse cx="32" cy="47.4" rx="4.2" ry="2.2" fill="#f472b6" />
              <path
                d="M26.8 42.2C29.4 41 34.6 41 37.2 42.2C35.4 43 28.6 43 26.8 42.2Z"
                fill="#f8fafc"
              />
            </g>
          )}

          {mood === "over" && (
            <g className="mf-mouth">
              <ellipse cx="32" cy="45.8" rx="7.6" ry="8.1" fill={`url(#${mouthGradId})`} />
              <ellipse cx="32" cy="50.4" rx="4.6" ry="2.6" fill="#fb7185" />
              <path
                d="M26.6 40.4C29.6 39 34.4 39 37.4 40.4C35.5 41.4 28.5 41.4 26.6 40.4Z"
                fill="#ffffff"
              />
            </g>
          )}

          {mood === "sad" && (
            <path
              className="mf-mouth"
              d="M24.2 45.8C27.2 41.6 36.8 41.6 39.8 45.8"
              stroke="#172554"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          )}

          {/* Gotas de sudor para choking */}
          {mood === "choking" && (
            <>
              <path
                className="mf-sweat mf-sweat-1"
                d="M50.5 19.5C50.5 19.5 55.2 26 55.2 29.4C55.2 32 53.1 34 50.5 34C47.9 34 45.8 32 45.8 29.4C45.8 26 50.5 19.5 50.5 19.5Z"
                fill={`url(#${dropGradId})`}
              />
              <path
                className="mf-sweat mf-sweat-2"
                d="M13.5 22C13.5 22 17.2 27.1 17.2 29.8C17.2 31.8 15.5 33.4 13.5 33.4C11.5 33.4 9.8 31.8 9.8 29.8C9.8 27.1 13.5 22 13.5 22Z"
                fill={`url(#${dropGradId})`}
              />
            </>
          )}

          {/* Lágrima azul brillante para sad */}
          {mood === "sad" && (
            <path
              className="mf-tear"
              d="M42.8 35.8C42.8 35.8 46.8 41.2 46.8 44.1C46.8 46.3 45 48.1 42.8 48.1C40.6 48.1 38.8 46.3 38.8 44.1C38.8 41.2 42.8 35.8 42.8 35.8Z"
              fill={`url(#${dropGradId})`}
            />
          )}
        </g>
      </svg>
    </span>
  );
}
