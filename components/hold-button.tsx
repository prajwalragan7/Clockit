"use client";

import { CheckCircle2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

type HoldTone = "success" | "warning" | "primary" | "danger";

const TONE: Record<HoldTone, { base: string; fill: string; text: string; fillText: string; ring: string }> = {
  success: {
    base: "border-success/35 bg-success-soft text-success-soft-foreground hover:border-success/55",
    fill: "bg-success",
    text: "text-success-soft-foreground",
    fillText: "text-success-foreground",
    ring: "focus-visible:ring-success/50",
  },
  warning: {
    base: "border-warning/40 bg-warning-soft text-warning-soft-foreground hover:border-warning/60",
    fill: "bg-warning",
    text: "text-warning-soft-foreground",
    fillText: "text-warning-foreground",
    ring: "focus-visible:ring-warning/50",
  },
  primary: {
    base: "border-primary/35 bg-primary-soft text-primary-soft-foreground hover:border-primary/55",
    fill: "bg-primary",
    text: "text-primary-soft-foreground",
    fillText: "text-primary-foreground",
    ring: "focus-visible:ring-ring/50",
  },
  danger: {
    base: "border-danger/35 bg-danger-soft text-danger-soft-foreground hover:border-danger/55",
    fill: "bg-danger",
    text: "text-danger-soft-foreground",
    fillText: "text-danger-foreground",
    ring: "focus-visible:ring-danger/50",
  },
};

/**
 * Tactile hold-to-confirm button: press and hold (~1.1s) to sweep-fill and confirm.
 * Supports mouse, touch, and keyboard (hold Space / Enter). Releasing early resets smoothly.
 */
export function HoldToConfirmButton({
  onConfirm,
  children,
  holdingLabel = "Keep holding…",
  doneLabel = "Confirmed!",
  tone = "primary",
  size = "default",
  durationMs = 1100,
  disabled = false,
  className,
  title,
  ariaLabel,
}: {
  onConfirm: () => void;
  children: ReactNode;
  holdingLabel?: string;
  doneLabel?: string;
  tone?: HoldTone;
  size?: "sm" | "default" | "lg";
  durationMs?: number;
  disabled?: boolean;
  className?: string;
  title?: string;
  ariaLabel?: string;
}) {
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0); // 0 → 100
  const [done, setDone] = useState(false);

  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);
  const doneTimerRef = useRef<number | null>(null);
  const activeRef = useRef(false);

  const stopAnim = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopAnim();
      if (doneTimerRef.current !== null) window.clearTimeout(doneTimerRef.current);
    };
  }, [stopAnim]);

  const cancel = useCallback(() => {
    if (!activeRef.current) return;
    activeRef.current = false;
    stopAnim();
    setHolding(false);
    setProgress(0);
  }, [stopAnim]);

  const begin = useCallback(() => {
    if (disabled || done || activeRef.current) return;
    activeRef.current = true;
    setHolding(true);
    startRef.current = performance.now();

    const tick = (now: number) => {
      if (!activeRef.current) return;
      const pct = Math.min(100, ((now - startRef.current) / durationMs) * 100);
      setProgress(pct);
      if (pct >= 100) {
        activeRef.current = false;
        setHolding(false);
        setDone(true);
        stopAnim();
        onConfirm();
        doneTimerRef.current = window.setTimeout(() => {
          setDone(false);
          setProgress(0);
        }, 1200);
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [disabled, done, durationMs, onConfirm, stopAnim]);

  const t = TONE[tone];
  const sz = {
    sm: "h-8 px-3 text-xs rounded-xl",
    default: "h-9.5 px-4 text-sm rounded-xl",
    lg: "h-11 px-5 text-[15px] rounded-xl",
  }[size];

  const fillPct = done ? 100 : progress;

  return (
    <button
      type="button"
      disabled={disabled}
      title={title ?? "Press and hold to confirm"}
      aria-label={ariaLabel}
      onPointerDown={(e) => {
        if (e.button !== 0 && e.pointerType === "mouse") return;
        begin();
      }}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) {
          e.preventDefault();
          begin();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          cancel();
        }
      }}
      className={cn(
        "relative inline-flex select-none items-center justify-center overflow-hidden border font-semibold whitespace-nowrap shadow-xs outline-none transition-[transform,border-color,box-shadow] duration-150 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50",
        "touch-none [&_svg]:size-4 [&_svg]:shrink-0",
        t.base,
        t.ring,
        holding && "scale-[0.98] shadow-md",
        done && "scale-[1.01] border-transparent shadow-md",
        sz,
        className,
      )}
    >
      {/* Animated sweep fill background */}
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-y-0 left-0",
          t.fill,
          !holding && !done && "transition-[width] duration-250 ease-out",
        )}
        style={{ width: `${fillPct}%` }}
      />

      {/* Base layer label (visible before sweep crosses it) */}
      <span className={cn("relative z-10 inline-flex items-center gap-2 transition-opacity duration-150", t.text)}>
        {done ? (
          <>
            <CheckCircle2 /> {doneLabel}
          </>
        ) : holding ? (
          <>
            {holdingLabel}
            <span className="tabular text-[11px] opacity-80">{Math.round(progress)}%</span>
          </>
        ) : (
          children
        )}
      </span>

      {/* Clipped contrasting foreground label revealed cleanly by the sweeping fill */}
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-0 z-20 inline-flex items-center justify-center gap-2 font-semibold",
          t.fillText,
          !holding && !done && "transition-[clip-path] duration-250 ease-out",
        )}
        style={{ clipPath: `inset(0 ${Math.max(0, 100 - fillPct)}% 0 0)` }}
      >
        {done ? (
          <>
            <CheckCircle2 /> {doneLabel}
          </>
        ) : holding ? (
          <>
            {holdingLabel}
            <span className="tabular text-[11px] opacity-90">{Math.round(progress)}%</span>
          </>
        ) : (
          children
        )}
      </span>
    </button>
  );
}
