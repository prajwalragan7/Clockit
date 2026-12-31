import { cn } from "@/lib/utils";

/** CLOCKIT wordmark. `light` for dark backgrounds (sidebar), `neutral` for the calm login palette. */
export function Logo({ className, light, neutral }: { className?: string; light?: boolean; neutral?: boolean }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <div
        className={cn(
          "relative grid size-8 place-items-center rounded-lg shadow-sm",
          light ? "bg-sidebar-active ring-1 ring-sidebar-accent/35" : neutral ? "bg-[#4f6355] shadow-[#4f6355]/20" : "bg-primary shadow-primary/20",
        )}
      >
        <svg viewBox="0 0 24 24" className={cn("size-[18px]", light ? "text-sidebar-accent" : "text-white")} fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <circle cx="12" cy="13" r="7.5" />
          <path d="M12 9.5V13l2.5 1.8" />
          <path d="M9.5 2.5h5" />
        </svg>
      </div>
      <div className="leading-none">
        <div className={cn("text-[15px] font-bold tracking-[0.18em]", light ? "text-white" : neutral ? "text-[#2f3430]" : "text-foreground")}>CLOCKIT</div>
        <div className={cn("mt-1 text-[10px] font-medium tracking-wider uppercase", light ? "text-sidebar-muted" : neutral ? "text-[#8a8a80]" : "text-muted-foreground")}>
          by DSR Global Solutions
        </div>
      </div>
    </div>
  );
}
