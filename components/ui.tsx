"use client";

import { cva, type VariantProps } from "class-variance-authority";
import { ChevronDown, X } from "lucide-react";
import {
  forwardRef,
  useEffect,
  useId,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type LabelHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { cn, initials } from "@/lib/utils";

/* ---------- Button ---------- */

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-medium transition-all duration-150 outline-none active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground shadow-sm shadow-primary/20 hover:bg-primary/92 hover:shadow-md hover:shadow-primary/25",
        secondary: "bg-muted text-foreground hover:bg-muted/75",
        outline: "border border-input bg-card shadow-xs hover:border-primary/40 hover:bg-muted/70",
        ghost: "hover:bg-muted/80 text-foreground",
        soft: "bg-primary-soft text-primary-soft-foreground hover:brightness-95 dark:hover:brightness-110",
        success: "bg-success text-success-foreground shadow-sm shadow-success/20 hover:bg-success/92 hover:shadow-md hover:shadow-success/25",
        warning: "bg-warning text-warning-foreground shadow-sm shadow-warning/20 hover:bg-warning/92 hover:shadow-md hover:shadow-warning/25",
        destructive: "bg-danger text-danger-foreground shadow-sm shadow-danger/20 hover:bg-danger/92 hover:shadow-md hover:shadow-danger/25",
        "destructive-soft": "bg-danger-soft text-danger-soft-foreground hover:brightness-95 dark:hover:brightness-110",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        default: "h-9 px-4",
        lg: "h-11 px-5 text-[15px]",
        icon: "size-9",
        "icon-sm": "size-8",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>>(
  ({ className, variant, size, ...props }, ref) => (
    <button ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />
  ),
);
Button.displayName = "Button";

export { buttonVariants };

/* ---------- Card ---------- */

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-xl border border-[var(--card-border)] bg-card shadow-xs transition-[border-color,box-shadow] duration-200 sm:rounded-2xl sm:shadow-[var(--card-shadow)]",
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({
  title,
  description,
  action,
  className,
  icon,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  icon?: ReactNode;
}) {
  return (
    <div className={cn("flex flex-col gap-2.5 px-4 pt-4 pb-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:px-5 sm:pt-5 sm:pb-3.5", className)}>
      <div className="flex min-w-0 items-start gap-2.5 sm:gap-3">
        {icon && (
          <div className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary-soft-foreground ring-1 ring-primary/10 sm:rounded-xl [&_svg]:size-4">
            {icon}
          </div>
        )}
        <div className="min-w-0">
          <h3 className="text-[14px] font-semibold leading-snug tracking-tight sm:text-[15px]">{title}</h3>
          {description && <p className="mt-0.5 text-xs text-muted-foreground sm:mt-1 sm:text-sm">{description}</p>}
        </div>
      </div>
      {action && <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">{action}</div>}
    </div>
  );
}

export function CardContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("px-4 pb-4 sm:px-5 sm:pb-5", className)} {...props} />;
}

/* ---------- Badge ---------- */

export function Badge({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap", className)}
      {...props}
    />
  );
}

/* ---------- Form controls ---------- */

const fieldBase =
  "w-full rounded-xl border border-input bg-card px-3 text-sm text-foreground shadow-xs outline-none transition-all duration-150 placeholder:text-muted-foreground/70 hover:border-ring/45 focus:border-ring focus:ring-3 focus:ring-ring/18 disabled:opacity-60";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn(fieldBase, "h-9.5", className)} {...props} />
));
Input.displayName = "Input";

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn(fieldBase, "min-h-20 py-2.5 leading-relaxed", className)} {...props} />
));
Textarea.displayName = "Textarea";

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className={cn("relative", className)}>
      <select className={cn(fieldBase, "ui-select h-9.5 pr-8")} {...props}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
    </div>
  );
}

export function Label({ className, ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("mb-1.5 block text-xs font-medium text-muted-foreground", className)} {...props} />;
}

export function Field({ label, htmlFor, children, hint, error, className }: { label: string; htmlFor?: string; children: ReactNode; hint?: string; error?: string; className?: string }) {
  return (
    <div className={className}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {error ? <p className="mt-1 text-xs text-danger">{error}</p> : hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-5.5 w-10 shrink-0 items-center rounded-full transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-ring/50 outline-none",
        checked ? "bg-primary shadow-inner shadow-black/10" : "bg-input",
      )}
    >
      <span className={cn("inline-block size-4 rounded-full bg-white shadow-sm transition-transform duration-200", checked ? "translate-x-5" : "translate-x-1")} />
    </button>
  );
}

/* ---------- Progress ---------- */

export function Progress({ value, className, tone = "primary" }: { value: number; className?: string; tone?: "primary" | "success" | "warning" | "danger" }) {
  const color = { primary: "bg-primary", success: "bg-success", warning: "bg-warning", danger: "bg-danger" }[tone];
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-muted", className)}>
      <div className={cn("h-full rounded-full transition-all duration-500 ease-out", color)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

/* ---------- Avatar ---------- */

export function Avatar({ name, color, size = "md", className }: { name: string; color?: string; size?: "xs" | "sm" | "md" | "lg"; className?: string }) {
  const sz = { xs: "size-5 text-[9px]", sm: "size-7 text-[11px]", md: "size-9 text-xs", lg: "size-12 text-sm" }[size];
  return (
    <span
      className={cn("inline-grid shrink-0 place-items-center rounded-full font-semibold text-white ring-2 ring-card", sz, className)}
      style={{ background: color ?? "var(--primary)" }}
      title={name}
    >
      {initials(name)}
    </span>
  );
}

/* ---------- Dialog ---------- */

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
}) {
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;
  const width = { sm: "max-w-md", md: "max-w-lg", lg: "max-w-2xl" }[size];
  // Portal to <body>: a dialog opened from inside the blurred top bar would otherwise be
  // trapped in (and clipped to) the bar, because backdrop-filter creates a containing block.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div className="absolute inset-0 animate-fade-in bg-slate-950/50 backdrop-blur-[3px]" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cn("relative flex max-h-[92vh] supports-[height:100dvh]:max-h-[92dvh] w-full animate-scale-in flex-col rounded-t-2xl border bg-card shadow-2xl sm:rounded-2xl", width)}
      >
        <div className="flex items-start justify-between gap-4 border-b px-6 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-semibold leading-snug">{title}</h2>
            {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
          </div>
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close">
            <X />
          </Button>
        </div>
        {children !== undefined && <div className="overflow-y-auto px-6 py-5">{children}</div>}
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t bg-muted/40 px-6 py-3 sm:rounded-b-2xl">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/** Accessible in-app replacement for browser window.confirm(). */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "default",
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "default" | "destructive" | "success";
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title={title}
      description={description}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button
            variant={variant}
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    />
  );
}

/* ---------- Tabs ---------- */

export function Tabs<T extends string>({
  value,
  onChange,
  items,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  items: { value: T; label: ReactNode; count?: number }[];
  className?: string;
}) {
  return (
    <div className={cn("inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border bg-muted/80 p-1 scrollbar-thin", className)} role="tablist">
      {items.map((it) => (
        <button
          key={it.value}
          role="tab"
          aria-selected={value === it.value}
          onClick={() => onChange(it.value)}
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-all duration-150",
            value === it.value ? "bg-card text-foreground shadow-sm ring-1 ring-border/70" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {it.label}
          {it.count !== undefined && it.count > 0 && (
            <span className="rounded-full bg-primary px-1.5 text-[10px] leading-4 text-primary-foreground">{it.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

/* ---------- Misc ---------- */

export function EmptyState({ icon, title, description, action }: { icon: ReactNode; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
      <div className="mb-3 grid size-12 place-items-center rounded-2xl bg-primary-soft/70 text-primary-soft-foreground [&_svg]:size-5">{icon}</div>
      <p className="text-sm font-medium">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
      <div className="min-w-0">
        <h1 className="text-xl font-bold tracking-tight sm:whitespace-nowrap sm:text-[26px]">{title}</h1>
        {description && <p className="mt-0.5 text-xs text-muted-foreground sm:mt-1 sm:text-sm">{description}</p>}
      </div>
      {actions && <div className="flex w-full shrink-0 flex-wrap items-center gap-2 sm:w-auto sm:justify-end">{actions}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  sub,
  icon,
  tone = "primary",
  progress,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon: ReactNode;
  tone?: "primary" | "success" | "warning" | "danger";
  progress?: number;
}) {
  const toneCls = {
    primary: "bg-primary-soft text-primary-soft-foreground ring-primary/10",
    success: "bg-success-soft text-success-soft-foreground ring-success/10",
    warning: "bg-warning-soft text-warning-soft-foreground ring-warning/10",
    danger: "bg-danger-soft text-danger-soft-foreground ring-danger/10",
  }[tone];
  const sheenCls = {
    primary: "sm:from-primary/6",
    success: "sm:from-success/7",
    warning: "sm:from-warning/8",
    danger: "sm:from-danger/8",
  }[tone];
  return (
    <Card className={cn("group relative overflow-hidden p-4 transition-all duration-200 sm:bg-gradient-to-br sm:via-card sm:to-card sm:p-5 sm:hover:-translate-y-0.5 sm:hover:border-primary/25 sm:hover:shadow-[var(--card-shadow-hover)]", sheenCls)}>
      <div className="flex items-start justify-between gap-2.5 sm:gap-3">
        <p className="text-xs font-medium text-muted-foreground sm:text-sm">{label}</p>
        <div className={cn("grid size-8 shrink-0 place-items-center rounded-lg ring-1 transition-transform duration-200 sm:size-10 sm:rounded-xl sm:group-hover:scale-105 [&_svg]:size-4 sm:[&_svg]:size-[18px]", toneCls)}>{icon}</div>
      </div>
      <div className="tabular mt-2 text-2xl font-bold leading-none tracking-tight sm:mt-2.5 sm:text-[30px]">{value}</div>
      {progress !== undefined && <Progress value={progress} tone={tone} className="mt-2.5 h-1.5 sm:mt-3.5" />}
      {sub && <p className="mt-1.5 truncate text-[11px] text-muted-foreground sm:mt-2 sm:text-xs" title={typeof sub === "string" ? sub : undefined}>{sub}</p>}
    </Card>
  );
}
