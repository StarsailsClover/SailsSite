import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Archive,
  BookMarked,
  BookOpen,
  Github,
  Home,
  Menu,
  Moon,
  Rss,
  Search,
  Sun,
  Tag as TagIcon,
  UserRound,
  Wrench,
  X,
} from "lucide-react";
import { channelMeta } from "@/lib/siteChannel";

type ThemeMode = "dark" | "light";

const navItems = [
  { to: "/", label: "主页", icon: Home, end: true },
  { to: "/articles", label: "文章", icon: BookOpen },
  { to: "/archive", label: "归档", icon: Archive },
  { to: "/tags", label: "标签", icon: TagIcon },
  { to: "/wiki", label: "Wiki", icon: BookMarked },
  { to: "/works", label: "作品", icon: Wrench },
  { to: "/about", label: "关于", icon: UserRound },
];

function readTheme(): ThemeMode {
  if (typeof window === "undefined") return "dark";
  const stored = window.localStorage.getItem("sails-tech-theme");
  return stored === "light" ? "light" : "dark";
}

export default function TechShell({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [theme, setTheme] = useState<ThemeMode>(readTheme);
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const mainRef = useRef<HTMLDivElement | null>(null);
  const mainContentRef = useRef<HTMLElement | null>(null);
  const focusMainAfterNavRef = useRef(false);

  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    window.setTimeout(() => menuButtonRef.current?.focus(), 0);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.techTheme = theme;
    const bg = theme === "dark" ? "#0a0b0c" : "#fbfbfa";
    document.documentElement.style.backgroundColor = bg;
    document.documentElement.style.setProperty("color-scheme", theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", bg);
    window.localStorage.setItem("sails-tech-theme", theme);
  }, [theme]);

  useEffect(() => {
    if (menuOpen) setMenuOpen(false);
    if (focusMainAfterNavRef.current) {
      focusMainAfterNavRef.current = false;
      mainContentRef.current?.focus();
    }
    // 仅处理路由跳转时的菜单关闭与焦点回落，避免影响初始挂载。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const main = mainRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    main?.setAttribute("inert", "");
    const timer = window.setTimeout(() => closeButtonRef.current?.focus(), 40);
    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = previousOverflow;
      main?.removeAttribute("inert");
    };
  }, [menuOpen]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "/" && !(event.target instanceof HTMLElement && /INPUT|TEXTAREA/.test(event.target.tagName))) {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === "Escape" && menuOpen) {
        event.preventDefault();
        closeMenu();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeMenu, menuOpen]);

  const sectionLabel = useMemo(() => {
    const match = navItems.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to),
    );
    if (location.pathname.startsWith("/articles/")) return "文章";
    if (location.pathname.startsWith("/collections/")) return "合集";
    return match?.label ?? "Sails's Tech.";
  }, [location.pathname]);

  useEffect(() => {
    if (!location.pathname.startsWith("/articles/")) {
      document.title = `${sectionLabel} · Sails's Tech. Blog`;
    }
  }, [location.pathname, sectionLabel]);

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    const value = query.trim();
    navigate(value ? `/articles?q=${encodeURIComponent(value)}` : "/articles");
  };

  return (
    <div className="tech-app">
      <a className="tech-skip-link" href="#tech-main">
        跳到正文
      </a>
      <aside
        id="tech-rail"
        className={`tech-rail ${menuOpen ? "is-open" : ""}`}
        aria-label="技术博客导航"
      >
        <div className="tech-rail-head">
          <Link to="/" className="tech-brand">
            <span>
              <strong>Sails's Tech.</strong>
              <small>{channelMeta.tech.subtitle}</small>
            </span>
          </Link>
          <button
            ref={closeButtonRef}
            type="button"
            className="tech-icon-button tech-rail-close"
            onClick={closeMenu}
            aria-label="关闭导航"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="tech-nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => {
                  focusMainAfterNavRef.current = true;
                  setMenuOpen(false);
                  window.setTimeout(() => {
                    if (!focusMainAfterNavRef.current) return;
                    focusMainAfterNavRef.current = false;
                    mainContentRef.current?.focus();
                  }, 180);
                }}
                className={({ isActive }) => `tech-nav-item ${isActive ? "is-active" : ""}`}
              >
                <Icon size={16} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="tech-rail-foot">
          <a className="tech-nav-item" href="https://github.com/StarsailsClover" target="_blank" rel="noreferrer">
            <Github size={16} />
            <span>GitHub</span>
          </a>
          <a className="tech-nav-item" href="/api/v1/feed.xml">
            <Rss size={16} />
            <span>RSS</span>
          </a>
          <button
            type="button"
            className="tech-nav-item"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            aria-label={theme === "dark" ? "切换到浅色" : "切换到深色"}
          >
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            <span>{theme === "dark" ? "浅色模式" : "深色模式"}</span>
          </button>
        </div>
      </aside>

      {menuOpen && (
        <button
          type="button"
          className="tech-rail-scrim"
          onClick={closeMenu}
          aria-label="关闭导航"
        />
      )}

      <div className="tech-main" ref={mainRef}>
        <header className="tech-topbar">
          <div className="tech-topbar-left">
            <button
              ref={menuButtonRef}
              type="button"
              className="tech-icon-button tech-menu-button"
              onClick={() => setMenuOpen(true)}
              aria-label="打开导航"
              aria-expanded={menuOpen}
              aria-controls="tech-rail"
            >
              <Menu size={18} />
            </button>
            <span className="tech-section-label">{sectionLabel}</span>
          </div>
          <form className="tech-search" onSubmit={submitSearch} role="search">
            <Search size={15} aria-hidden="true" />
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索文章 / 标签"
              aria-label="搜索文章"
            />
            <kbd>/</kbd>
          </form>
          <div className="tech-topbar-right">
            <a
              className="tech-icon-button"
              href="https://github.com/StarsailsClover"
              target="_blank"
              rel="noreferrer"
              aria-label="GitHub"
              title="GitHub"
            >
              <Github size={17} />
            </a>
            <button
              type="button"
              className="tech-icon-button"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              aria-label="切换主题"
              title="切换主题"
            >
              {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
            </button>
          </div>
        </header>

        <main ref={mainContentRef} id="tech-main" className="tech-content" tabIndex={-1}>
          {children}
        </main>

        <footer className="tech-footer">
          <span>© {new Date().getFullYear()} StarsailsClover · Sails's Tech. Blog</span>
          <span>
            <a href="https://sails.primaai.top">飞流星墅</a>
            <a href="/api/v1/feed.xml">RSS</a>
          </span>
        </footer>
      </div>
    </div>
  );
}
