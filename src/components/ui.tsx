// Small shared building blocks that follow the design system.
import type { ButtonHTMLAttributes, ReactNode } from "react";

export function ScoreRing({
  score,
  color,
  size = 48,
}: {
  score: number | null;
  color: string;
  size?: number;
}) {
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-full bg-surface font-serif font-bold text-ink"
      style={{
        width: size,
        height: size,
        border: `${size > 60 ? 4 : 2.5}px solid ${color}`,
        fontSize: size * 0.34,
      }}
    >
      {score === null ? "–" : score.toFixed(1)}
    </div>
  );
}

export function Chip({
  selected,
  onClick,
  children,
  dotColor,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
  dotColor?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-sm font-medium ${
        selected ? "border-ink bg-ink text-white" : "border-hairline bg-surface text-ink"
      }`}
    >
      {dotColor && <span className="h-2 w-2 rounded-full" style={{ background: dotColor }} />}
      {children}
    </button>
  );
}

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" }) {
  const look =
    variant === "primary"
      ? "bg-ink text-white disabled:opacity-40"
      : "border border-hairline bg-surface text-ink disabled:opacity-40";
  return (
    <button
      {...props}
      className={`min-h-12 rounded-full px-6 text-[15px] font-bold ${look} ${className}`}
    />
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-[22px] bg-surface shadow-[0_6px_20px_rgba(30,36,51,0.07)] ${className}`}>
      {children}
    </div>
  );
}
