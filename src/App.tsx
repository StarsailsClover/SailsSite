import { lazy, Suspense, useLayoutEffect } from "react";
import {
  BrowserRouter,
  Navigate,
  NavLink,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { Github, Home as HomeIcon, Music2, PenLine, Rss, UserRound } from "lucide-react";
import AmllFullPlayer from "@/components/music/AmllFullPlayer";
import FloatingMusicPlayer from "@/components/music/FloatingMusicPlayer";
import { MusicProvider } from "@/components/music/MusicProvider";
import { useSiteText } from "@/hooks/useSiteText";
import { detectChannel, isAdminHostname } from "@/lib/siteChannel";
import TechShell from "@/tech/TechShell";
import "@/tech/tech.css";

const Home = lazy(() => import("@/pages/Home"));
const Blog = lazy(() => import("@/pages/Blog"));
const BlogPost = lazy(() => import("@/pages/BlogPost"));
const Collection = lazy(() => import("@/pages/Collection"));
const Tag = lazy(() => import("@/pages/Tag"));
const GitHub = lazy(() => import("@/pages/GitHub"));
const About = lazy(() => import("@/pages/About"));
const Feed = lazy(() => import("@/pages/Feed"));
const Music = lazy(() => import("@/pages/Music"));
const MusicAlbum = lazy(() => import("@/pages/MusicAlbum"));
const MusicPlaylist = lazy(() => import("@/pages/MusicPlaylist"));
const Studio = lazy(() => import("@/pages/Studio"));
const TechHome = lazy(() => import("@/tech/TechHome"));
const TechArticles = lazy(() => import("@/tech/TechArticles"));
const TechArchive = lazy(() =>
  import("@/tech/TechArticles").then((module) => ({ default: module.TechArchive })),
);
const TechTags = lazy(() =>
  import("@/tech/TechPages").then((module) => ({ default: module.TechTags })),
);
const TechTagDetail = lazy(() =>
  import("@/tech/TechPages").then((module) => ({ default: module.TechTagDetail })),
);
const TechWorks = lazy(() =>
  import("@/tech/TechPages").then((module) => ({ default: module.TechWorks })),
);
const TechAbout = lazy(() =>
  import("@/tech/TechPages").then((module) => ({ default: module.TechAbout })),
);
const TechArticle = lazy(() => import("@/tech/TechArticle"));
const TechCollection = lazy(() => import("@/tech/TechCollection"));
const TechWikiIndex = lazy(() => import("@/tech/TechWikiIndex"));
const TechWikiEntry = lazy(() => import("@/tech/TechWikiEntry"));

const navItems = [
  { to: "/", key: "villa", icon: HomeIcon },
  { to: "/blog", key: "blog", icon: PenLine },
  { to: "/github", key: "github", icon: Github },
  { to: "/about", key: "about", icon: UserRound },
  { to: "/feed", key: "feed", icon: Rss },
  { to: "/music", key: "music", icon: Music2 },
];

function RouteFallback() {
  return <div className="route-loading">正在穿过雾谷…</div>;
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [pathname]);
  return null;
}

function SiteShell() {
  const text = useSiteText();
  return (
    <>
      <nav className="site-nav" aria-label="主导航">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                className="nav-mark"
                aria-label={text.nav[item.key] ?? item.key}
                title={text.nav[item.key] ?? item.key}
              >
              <Icon size={15} />
              <span>{text.nav[item.key] ?? item.key}</span>
            </NavLink>
          );
        })}
      </nav>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/blog" element={<Blog />} />
        <Route path="/blog/:slug" element={<BlogPost />} />
        <Route path="/collections/:slug" element={<Collection />} />
        <Route path="/tags/:tag" element={<Tag />} />
        <Route path="/editor" element={<Navigate to="/blog" replace />} />
        <Route path="/github" element={<GitHub />} />
        <Route path="/about" element={<About />} />
        <Route path="/feed" element={<Feed />} />
        <Route path="/music" element={<Music />} />
        <Route path="/music/playlist/:slug" element={<MusicPlaylist />} />
        <Route path="/music/:slug" element={<MusicAlbum />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <FloatingMusicPlayer />
      <AmllFullPlayer />
    </>
  );
}

function TechRoutes() {
  return (
    <Routes>
      <Route path="/" element={<TechHome />} />
      <Route path="/articles" element={<TechArticles />} />
      <Route path="/articles/:slug" element={<TechArticle />} />
      <Route path="/collections/:slug" element={<TechCollection />} />
      <Route path="/archive" element={<TechArchive />} />
      <Route path="/tags" element={<TechTags />} />
      <Route path="/tags/:tag" element={<TechTagDetail />} />
      <Route path="/wiki" element={<TechWikiIndex />} />
      <Route path="/wiki/:title" element={<TechWikiEntry />} />
      <Route path="/works" element={<TechWorks />} />
      <Route path="/about" element={<TechAbout />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  const channel = detectChannel(window.location.hostname);
  const isAdminHost = isAdminHostname(window.location.hostname);
  const isLocalStudio =
    ["127.0.0.1", "localhost"].includes(window.location.hostname) &&
    window.location.pathname.startsWith("/studio");

  if (isAdminHost || isLocalStudio) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <Studio />
      </Suspense>
    );
  }

  if (channel === "tech") {
    return (
      <BrowserRouter>
        <ScrollToTop />
        <Suspense fallback={<RouteFallback />}>
          <TechShell>
            <TechRoutes />
          </TechShell>
        </Suspense>
      </BrowserRouter>
    );
  }

  return (
    <BrowserRouter>
      <MusicProvider>
        <ScrollToTop />
        <Suspense fallback={<RouteFallback />}>
          <SiteShell />
        </Suspense>
      </MusicProvider>
    </BrowserRouter>
  );
}
