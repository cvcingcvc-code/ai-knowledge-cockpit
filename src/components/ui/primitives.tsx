import type { ReactNode } from "react";
import clsx from "clsx";

export function PageHeader({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="mb-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-ink-900 dark:text-ink-50">{title}</h1>
          {description && <p className="mt-1 text-sm text-ink-500 dark:text-ink-400">{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  sub,
  tone = "default",
}: {
  label: string;
  value: string | number;
  sub?: string;
  tone?: "default" | "accent" | "warn";
}) {
  return (
    <div className="rounded-xl border border-ink-200/80 bg-white p-3.5 dark:border-ink-800 dark:bg-ink-900">
      <p className="text-[11px] font-medium text-ink-400">{label}</p>
      <p
        className={clsx(
          "mt-1 text-xl font-semibold tabular-nums",
          tone === "accent" && "text-accent-600",
          tone === "warn" && "text-amber-600",
          tone === "default" && "text-ink-900 dark:text-ink-50"
        )}
      >
        {value}
      </p>
      {sub && <p className="mt-0.5 text-[11px] text-ink-400">{sub}</p>}
    </div>
  );
}

export function EmptyState({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-dashed border-ink-200 px-5 py-9 text-center dark:border-ink-700">
      <p className="text-sm font-medium text-ink-700 dark:text-ink-200">{title}</p>
      {hint && <p className="mx-auto mt-1.5 max-w-md text-xs leading-5 text-ink-400">{hint}</p>}
      {action && <div className="mt-3.5 flex justify-center">{action}</div>}
    </div>
  );
}

export function SectionCard({
  title,
  hint,
  action,
  children,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="card-pad">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h2 className="section-title">{title}</h2>
          {hint && <p className="mt-0.5 text-[11px] text-ink-400">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
