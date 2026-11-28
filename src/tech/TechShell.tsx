import {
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

  useEffect(() => {
    document.documentElement.dataset.techTheme = theme;
    document.documentElement.style.backgroundColor = theme === "dark" ? "#0a0b0c" : "#fbfbfa";
    window.localStorage.setItem("sails-tech-theme", theme);
  }, [theme]);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "/" && !(event.target instanceof HTMLElement && /INPUT|TEXTAREA/.test(event.target.tagName))) {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const sectionLabel = useMemo(() => {
    const match = navItems.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to),
    );
    if (location.pathname.startsWith("/articles/")) return "文章";
    return match?.label ?? "Sail's Tech.";
  }, [location.pathname]);

  useEffect(() => {
    if (!location.pathname.startsWith("/articles/")) {
      document.title = `${sectionLabel} · Sail's Tech. Blog`;
    }
  }, [location.pathname, sectionLabel]);

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    const value = query.trim();
    navigate(value ? `/articles?q=${encodeURIComponent(value)}` : "/articles");
  };

  return (
    <div className="tech-app">
      <aside className={`tech-rail ${menuOpen ? "is-open" : ""}`} aria-label="技术博客导航">
        <div className="tech-rail-head">
          <Link to="/" className="tech-brand">
            <span className="tech-brand-mark" aria-hidden="true">S</span>
            <span>
              <strong>Sail's Tech.</strong>
              <small>{channelMeta.tech.subtitle}</small>
            </span>
          </Link>
          <button
            type="button"
            className="tech-icon-button tech-rail-close"
            onClick={() => setMenuOpen(false)}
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
          <p className="tech-rail-note">
            工程笔记 / 逆向分析 / 系统设计
          </p>
        </div>
      </aside>

      {menuOpen && (
        <button
          type="button"
          className="tech-rail-scrim"
          onClick={() => setMenuOpen(false)}
          aria-label="关闭导航"
        />
      )}

      <div className="tech-main">
        <header className="tech-topbar">
          <div className="tech-topbar-left">
            <button
              type="button"
              className="tech-icon-button tech-menu-button"
              onClick={() => setMenuOpen(true)}
              aria-label="打开导航"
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

        <main className="tech-content">{children}</main>

        <footer className="tech-footer">
          <span>© {new Date().getFullYear()} StarsailsClover · Sail's Tech. Blog</span>
          <span>
            <a href="https://sails.primaai.top">飞流星墅</a>
            <a href="/api/v1/feed.xml">RSS</a>
          </span>
        </footer>
      </div>
    </div>
  );
}
