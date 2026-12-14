"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Activity,
  Upload,
  Radio,
  GitBranch,
  Radar,
  BookOpen,
  Network,
  Lightbulb,
  Target,
  PenLine,
  Archive,
  BarChart3,
  Settings,
  Menu,
  X,
  Sun,
  Moon,
  Search,
} from "lucide-react";
import clsx from "clsx";
import { GlobalSearch } from "./global-search";
import { QuickSparkModal } from "./quick-spark";

const NAV = [
  { href: "/", label: "今日工作台", icon: LayoutDashboard },
  { href: "/telemetry", label: "实时驾驶舱", icon: Activity },
  { href: "/x-radar", label: "X 风格雷达", icon: Radio },
  { href: "/absorber", label: "知识库吸收", icon: GitBranch },
  { href: "/ingest", label: "文件接入台", icon: Upload },
  { href: "/feed", label: "AI 情报", icon: Radar },
  { href: "/knowledge", label: "知识百科", icon: BookOpen },
  { href: "/graph", label: "知识图谱", icon: Network },
  { href: "/inspiration", label: "灵感收集", icon: Lightbulb },
  { href: "/topics", label: "选题研究", icon: Target },
  { href: "/studio", label: "创作工作室", icon: PenLine },
  { href: "/assets", label: "资产库", icon: Archive },
  { href: "/review", label: "复核与复盘", icon: BarChart3 },
  { href: "/settings", label: "系统设置", icon: Settings },
];

function useTheme() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
  }, []);
  const toggle = () => {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("acl-theme", next ? "dark" : "light");
    } catch {
      /* ignore */
    }
    setDark(next);
  };
  return { dark, toggle };
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [sparkOpen, setSparkOpen] = useState(false);
  const [exportFrameless, setExportFrameless] = useState(false);
  const { dark, toggle } = useTheme();

  useEffect(() => {
    if (pathname === "/telemetry" && typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      setExportFrameless(sp.get("export") === "1");
    } else {
      setExportFrameless(false);
    }
  }, [pathname]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && e.shiftKey) {
        e.preventDefault();
        setSparkOpen(true);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && !e.shiftKey) {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className={exportFrameless ? "min-h-screen" : "flex min-h-screen"}>
      {/* desktop sidebar */}
      {!exportFrameless && (
      <aside className="hidden w-56 shrink-0 border-r border-ink-200 bg-white lg:flex lg:flex-col dark:border-ink-800 dark:bg-ink-900">
        <BrandBlock />
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-4">
          {NAV.map((item) => {
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={clsx(
                  "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors",
                  active
                    ? "bg-accent-50 font-medium text-accent-800 dark:bg-accent-900/30 dark:text-accent-200"
                    : "text-ink-600 hover:bg-ink-50 hover:text-ink-900 dark:text-ink-300 dark:hover:bg-ink-800 dark:hover:text-ink-50"
                )}
              >
                <Icon size={16} className="shrink-0" />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <SidebarFooter
          dark={dark}
          onToggleTheme={toggle}
          onSearch={() => setSearchOpen(true)}
          onSpark={() => setSparkOpen(true)}
        />
      </aside>
      )}

      {/* mobile drawer */}
      {!exportFrameless && mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-ink-950/40" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-64 flex-col border-r border-ink-200 bg-white dark:border-ink-800 dark:bg-ink-900">
            <div className="flex items-center justify-between px-3 pt-3">
              <Brand />
              <button className="btn-ghost" onClick={() => setMobileOpen(false)} aria-label="关闭菜单">
                <X size={18} />
              </button>
            </div>
            <nav className="mt-2 flex-1 space-y-0.5 overflow-y-auto px-2 pb-4">
              {NAV.map((item) => {
                const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={clsx(
                      "flex items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-sm",
                      active
                        ? "bg-accent-50 font-medium text-accent-800 dark:bg-accent-900/30 dark:text-accent-200"
                        : "text-ink-600 dark:text-ink-300"
                    )}
                  >
                    <Icon size={16} />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
            <SidebarFooter
          dark={dark}
          onToggleTheme={toggle}
          onSearch={() => setSearchOpen(true)}
          onSpark={() => setSparkOpen(true)}
        />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* mobile top bar */}
        {!exportFrameless && (
        <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-ink-200 bg-white/90 px-3 py-2 backdrop-blur lg:hidden dark:border-ink-800 dark:bg-ink-900/90">
          <button className="btn-ghost" onClick={() => setMobileOpen(true)} aria-label="打开菜单">
            <Menu size={18} />
          </button>
          <Brand compact />
          <div className="ml-auto flex items-center gap-1">
            <button className="btn-ghost" onClick={() => setSearchOpen(true)} aria-label="搜索">
              <Search size={17} />
            </button>
            <button className="btn-ghost" onClick={toggle} aria-label="切换主题">
              {dark ? <Sun size={17} /> : <Moon size={17} />}
            </button>
          </div>
        </header>
        )}

        <main className={exportFrameless ? "m-0 p-0" : "min-w-0 flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-7"}>
          <div className={exportFrameless ? "m-0 p-0" : "mx-auto w-full max-w-6xl"}>{children}</div>
        </main>
      </div>

      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
      <QuickSparkModal open={sparkOpen} onClose={() => setSparkOpen(false)} />
    </div>
  );
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className={clsx("flex items-center gap-2", compact ? "" : "px-4 py-4")}>
      <span className="grid h-7 w-7 place-items-center rounded-lg bg-accent-600 text-[13px] font-bold text-white">
        AI
      </span>
      <span className="flex flex-col leading-tight">
        <span className="text-[13px] font-semibold text-ink-900 dark:text-ink-50">Knowledge Cockpit</span>
        {!compact && (
          <span className="text-[10px] text-ink-400">真实数据知识驾驶舱</span>
        )}
      </span>
    </Link>
  );
}

function BrandBlock() {
  return (
    <div className="border-b border-ink-100 dark:border-ink-800">
      <Brand />
    </div>
  );
}

function SidebarFooter({
  dark,
  onToggleTheme,
  onSearch,
  onSpark,
}: {
  dark: boolean;
  onToggleTheme: () => void;
  onSearch: () => void;
  onSpark: () => void;
}) {
  return (
    <div className="border-t border-ink-100 px-2 py-2 dark:border-ink-800">
      <button className="btn-ghost w-full justify-start" onClick={onSpark}>
        <Lightbulb size={15} />
        速记灵感
        <kbd className="ml-auto rounded border border-ink-200 px-1 text-[10px] text-ink-400 dark:border-ink-700">
          ⇧^K
        </kbd>
      </button>
      <button className="btn-ghost w-full justify-start" onClick={onSearch}>
        <Search size={15} />
        搜索
        <kbd className="ml-auto rounded border border-ink-200 px-1 text-[10px] text-ink-400 dark:border-ink-700">
          Ctrl K
        </kbd>
      </button>
      <button className="btn-ghost w-full justify-start" onClick={onToggleTheme}>
        {dark ? <Sun size={15} /> : <Moon size={15} />}
        {dark ? "浅色模式" : "深色模式"}
      </button>
      <p className="px-2 pb-1 pt-1.5 text-[10px] leading-4 text-ink-400">
        本地数据 · 不上传云端
      </p>
    </div>
  );
}
