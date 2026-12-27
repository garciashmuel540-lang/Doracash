import { cn } from "@/lib/cn";

export type MoodFaceState = "happy" | "choking" | "over" | "sad";

const MOOD_LABELS: Record<MoodFaceState, string> = {
  happy: "Estado alegre",
  choking: "Al límite del presupuesto",
  over: "Presupuesto excedido",
  sad: "Ahorros bajaron",
};

const MOOD_EMOJIS: Record<MoodFaceState, string> = {
  happy: "😄",
  choking: "😰",
  over: "😱",
  sad: "😢",
};

export function MoodFace({
  mood,
  size = 32,
  className,
}: {
  mood: MoodFaceState;
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={cn("mood-emoji mood-face", className)}
      data-mood={mood}
      role="img"
      aria-label={MOOD_LABELS[mood]}
      style={{
        fontSize: `${size}px`,
        lineHeight: 1,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
       <span className="mood-emoji-glyph" aria-hidden="true">{MOOD_EMOJIS[mood]}</span>
    </span>
  );
}
