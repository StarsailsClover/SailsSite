import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Highlighter,
  Languages,
  LoaderCircle,
} from "lucide-react";
import MarkdownView, {
  type AnnotationSelection,
} from "@/components/MarkdownView";
import ArticleComments from "@/tech/ArticleComments";
import TechAnnotationPanel from "@/tech/TechAnnotationPanel";
import {
  getCommentSession,
  getPostWithTranslation,
  listAnnotations,
  listPosts,
  listWikiTerms,
  type AnnotationThread,
  type CommentSessionUser,
  type Post,
  type PostSummary,
  type PostTranslationInfo,
  type WikiTerm,
} from "@/lib/api";

type TocItem = { id: string; text: string; level: number };
type ArticleLanguage = "zh" | "en" | "ko";
type CommentSessionState = {
  user: CommentSessionUser | null;
  authConfigured: boolean;
} | null;
type AnnotationPanelState =
  | { mode: "all" }
  | { mode: "selection"; selection: AnnotationSelection }
  | { mode: "thread"; threadId: string };

const languages: Array<{ value: ArticleLanguage; label: string; short: string }> = [
  { value: "zh", label: "中文", short: "中" },
  { value: "en", label: "English", short: "EN" },
  { value: "ko", label: "한국어", short: "KO" },
];

function normalizeLanguage(value: string | null): ArticleLanguage {
  return value === "en" || value === "ko" ? value : "zh";
}

function formatTranslationTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 10);
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export default function TechArticle() {
  const { slug = "" } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedLanguage = normalizeLanguage(searchParams.get("lang"));
  const [post, setPost] = useState<Post | null>(null);
  const [activeLanguage, setActiveLanguage] = useState<ArticleLanguage>("zh");
  const [translations, setTranslations] = useState<PostTranslationInfo[]>([]);
  const [wikiTerms, setWikiTerms] = useState<WikiTerm[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [neighbours, setNeighbours] = useState<{ prev?: PostSummary; next?: PostSummary }>({});
  const [toc, setToc] = useState<TocItem[]>([]);
  const [activeId, setActiveId] = useState("");
  const [progress, setProgress] = useState(0);
  const [annotationThreads, setAnnotationThreads] = useState<
    AnnotationThread[]
  >([]);
  const [annotationPanel, setAnnotationPanel] =
    useState<AnnotationPanelState | null>(null);
  const [annotationQuote, setAnnotationQuote] = useState<{
    threadId: string;
    quote: string;
  } | null>(null);
  const [commentSession, setCommentSession] =
    useState<CommentSessionState>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  const refreshAnnotations = useCallback(async () => {
    if (!slug) return;
    const threads = await listAnnotations(slug);
    setAnnotationThreads(threads);
  }, [slug]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setToc([]);
    setActiveId("");
    setAnnotationThreads([]);
    setAnnotationPanel(null);
    setAnnotationQuote(null);
    getPostWithTranslation(slug, requestedLanguage)
      .then((data) => {
        if (!active) return;
        setPost(data.post);
        setActiveLanguage(normalizeLanguage(data.lang));
        setTranslations(data.translations || []);
        document.title = `${data.post.title} · Sails's Tech. Blog`;
        document.documentElement.lang =
          data.lang === "en" ? "en" : data.lang === "ko" ? "ko" : "zh-CN";
      })
      .catch(() => {
        if (!active) return;
        setPost(null);
        setError("这篇文章不存在，或者尚未发布。");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [requestedLanguage, slug]);

  useEffect(() => {
    let active = true;
    listWikiTerms(slug)
      .then((items) => {
        if (active) setWikiTerms(items);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    let active = true;
    refreshAnnotations().catch(() => {
      if (active) setAnnotationThreads([]);
    });
    getCommentSession()
      .then((value) => {
        if (active) setCommentSession(value);
      })
      .catch(() => {
        if (active) {
          setCommentSession({ user: null, authConfigured: false });
        }
      });
    return () => {
      active = false;
    };
  }, [refreshAnnotations]);

  useEffect(() => {
    let active = true;
    listPosts({ limit: 50 })
      .then((data) => {
        if (!active) return;
        const index = data.posts.findIndex((item) => item.slug === slug);
        setNeighbours({
          prev: index > 0 ? data.posts[index - 1] : undefined,
          next: index >= 0 && index < data.posts.length - 1 ? data.posts[index + 1] : undefined,
        });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    if (!post) return;
    let observer: IntersectionObserver | null = null;
    const timer = window.setTimeout(() => {
      const root = bodyRef.current;
      if (!root) return;
      const headings = [...root.querySelectorAll<HTMLElement>(".markdown-body h2, .markdown-body h3")];
      const items = headings.map((heading, index) => {
        const id = heading.id || `section-${index + 1}`;
        heading.id = id;
        return { id, text: heading.textContent?.trim() || id, level: heading.tagName === "H2" ? 2 : 3 };
      });
      setToc(items);
      if (items.length === 0) return;
      observer = new IntersectionObserver(
        (entries) => {
          const visible = entries
            .filter((entry) => entry.isIntersecting)
            .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
          if (visible[0]) setActiveId(visible[0].target.id);
        },
        { rootMargin: "-96px 0px -65% 0px" },
      );
      headings.forEach((heading) => observer?.observe(heading));
    }, 120);
    return () => {
      window.clearTimeout(timer);
      observer?.disconnect();
    };
  }, [post]);

  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const max = doc.scrollHeight - doc.clientHeight;
      setProgress(max > 0 ? Math.min(100, (doc.scrollTop / max) * 100) : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const published = useMemo(() => (post?.publishedAt || post?.createdAt || "").slice(0, 10), [post]);
  const translationByLanguage = useMemo(
    () => new Map(translations.map((item) => [item.lang, item])),
    [translations],
  );
  const currentTranslation = translationByLanguage.get(activeLanguage);
  const requestedTranslationMissing =
    requestedLanguage !== "zh" && activeLanguage !== requestedLanguage;
  const activeAnnotationThread = useMemo(() => {
    if (annotationPanel?.mode !== "thread") return null;
    return (
      annotationThreads.find(
        (thread) => thread.id === annotationPanel.threadId,
      ) || null
    );
  }, [annotationPanel, annotationThreads]);
  const annotationMessageCount = useMemo(
    () =>
      annotationThreads.reduce(
        (sum, thread) => sum + thread.messageCount,
        0,
      ),
    [annotationThreads],
  );

  const chooseLanguage = (language: ArticleLanguage) => {
    const next = new URLSearchParams(searchParams);
    if (language === "zh") next.delete("lang");
    else next.set("lang", language);
    setSearchParams(next, { replace: false });
  };

  const requestAnnotation = useCallback(
    (selection: AnnotationSelection) => {
      const existing = annotationThreads.find(
        (thread) =>
          thread.quote === selection.quote &&
          thread.prefix === selection.prefix &&
          thread.suffix === selection.suffix,
      );
      setAnnotationPanel(
        existing
          ? { mode: "thread", threadId: existing.id }
          : { mode: "selection", selection },
      );
    },
    [annotationThreads],
  );

  const openAnnotation = useCallback((threadId: string) => {
    setAnnotationPanel({ mode: "thread", threadId });
  }, []);

  const closeAnnotationPanel = useCallback(() => {
    setAnnotationPanel(null);
  }, []);

  const updateAnnotationThread = useCallback((thread: AnnotationThread) => {
    setAnnotationThreads((current) => {
      const exists = current.some((item) => item.id === thread.id);
      if (!exists) return [...current, thread];
      return current.map((item) => (item.id === thread.id ? thread : item));
    });
    setAnnotationPanel({ mode: "thread", threadId: thread.id });
  }, []);

  const quoteAnnotationForComment = useCallback((thread: AnnotationThread) => {
    setAnnotationQuote({ threadId: thread.id, quote: thread.quote });
    setAnnotationPanel(null);
    window.setTimeout(() => {
      document
        .getElementById("article-comments")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  }, []);

  if (loading) {
    return (
      <div className="tech-state">
        <LoaderCircle size={18} className="spin" />
        正在读取文章…
      </div>
    );
  }

  if (!post) {
    return (
      <div className="tech-page">
        <div className="tech-empty">
          <strong>{error}</strong>
          <Link className="tech-text-link" to="/articles">
            返回文章列表
          </Link>
        </div>
      </div>
    );
  }

  return (
    <article className="tech-article">
      <div className="tech-reading-progress" aria-hidden="true">
        <span style={{ width: `${progress}%` }} />
      </div>

      <header className="tech-article-head">
        <div className="tech-article-kicker-row">
          <Link className="tech-back-link" to="/articles">
            <ArrowLeft size={14} />
            全部文章
          </Link>
          <div className="tech-language-switch" role="group" aria-label="文章语言">
            <Languages size={14} aria-hidden="true" />
            {languages.map((item) => {
              const available =
                item.value === "zh" || translationByLanguage.has(item.value);
              return (
                <button
                  type="button"
                  key={item.value}
                  className={activeLanguage === item.value ? "is-active" : ""}
                  onClick={() => chooseLanguage(item.value)}
                  disabled={!available}
                  aria-pressed={activeLanguage === item.value}
                  title={available ? item.label : `${item.label} 译文尚未生成`}
                >
                  <span className="tech-language-long">{item.label}</span>
                  <span className="tech-language-short">{item.short}</span>
                </button>
              );
            })}
          </div>
        </div>
        <p className="tech-eyebrow">
          <time dateTime={published}>{published}</time> · {post.readingMinutes} min read
        </p>
        <h1>{post.title}</h1>
        {post.description && <p className="tech-article-lead">{post.description}</p>}
        <div className="tech-article-meta">
          <span className="tech-tag-row">
            {post.tags.map((tag) => (
              <Link key={tag} to={`/tags/${encodeURIComponent(tag)}`}>
                {tag}
              </Link>
            ))}
          </span>
          {activeLanguage !== "zh" && currentTranslation && (
            <span className="tech-translation-note">
              Machine translation · {formatTranslationTime(currentTranslation.translatedAt)}
            </span>
          )}
        </div>
        {(post.collections ?? []).length > 0 && (
          <div className="tech-article-collections">
            <span>收录于</span>
            {post.collections.map((collection) => (
              <Link
                key={collection.id}
                to={`/collections/${encodeURIComponent(collection.slug)}`}
              >
                {collection.title}
              </Link>
            ))}
          </div>
        )}
        {requestedTranslationMissing && (
          <p className="tech-translation-notice" role="status">
            该语言的新译文尚未就绪，当前显示中文原文。中文内容变化后，定时任务会自动更新译文。
          </p>
        )}
      </header>

      <div className="tech-article-layout">
        <div ref={bodyRef} className="tech-article-body">
          <MarkdownView
            source={post.bodyMarkdown}
            wikiTerms={wikiTerms}
            annotationThreads={annotationThreads}
            annotationEnabled
            onRequestAnnotation={requestAnnotation}
            onOpenAnnotation={openAnnotation}
          />
        </div>
        {toc.length > 1 && (
          <aside className="tech-toc" aria-label="目录">
            <p>目录</p>
            <ol>
              {toc.map((item) => (
                <li key={item.id} className={`level-${item.level} ${activeId === item.id ? "is-active" : ""}`}>
                  <a
                    href={`#${item.id}`}
                    aria-current={activeId === item.id ? "location" : undefined}
                  >
                    {item.text}
                  </a>
                </li>
              ))}
            </ol>
          </aside>
        )}
      </div>

      <button
        type="button"
        className="tech-annotation-summary"
        onClick={() => setAnnotationPanel({ mode: "all" })}
      >
        <Highlighter size={16} aria-hidden="true" />
        <span>
          <strong>
            {annotationThreads.length > 0
              ? `本文有 ${annotationThreads.length} 条批注`
              : "选中文字即可批注"}
          </strong>
          {annotationThreads.length > 0 && (
            <small>
              {annotationMessageCount} 条留言 · 选中文字继续参与
            </small>
          )}
        </span>
        <ArrowRight size={15} aria-hidden="true" />
      </button>

      <nav className="tech-article-nav">
        {neighbours.prev ? (
          <Link to={`/articles/${encodeURIComponent(neighbours.prev.slug)}`}>
            <span>
              <ArrowLeft size={13} /> 上一篇
            </span>
            <strong>{neighbours.prev.title}</strong>
          </Link>
        ) : (
          <span />
        )}
        {neighbours.next && (
          <Link to={`/articles/${encodeURIComponent(neighbours.next.slug)}`} className="is-next">
            <span>
              下一篇 <ArrowRight size={13} />
            </span>
            <strong>{neighbours.next.title}</strong>
          </Link>
        )}
      </nav>

      <ArticleComments
        postSlug={post.slug}
        session={commentSession}
        onSessionChange={setCommentSession}
        annotationQuote={annotationQuote}
        onClearAnnotationQuote={() => setAnnotationQuote(null)}
        onOpenAnnotation={openAnnotation}
      />

      {annotationPanel && (
        <TechAnnotationPanel
          mode={annotationPanel.mode}
          selection={
            annotationPanel.mode === "selection"
              ? annotationPanel.selection
              : null
          }
          thread={activeAnnotationThread}
          threads={annotationThreads}
          session={commentSession}
          onClose={closeAnnotationPanel}
          onOpenThread={openAnnotation}
          onThreadUpdated={updateAnnotationThread}
          onRefresh={refreshAnnotations}
          onQuoteForComment={quoteAnnotationForComment}
          postSlug={post.slug}
        />
      )}
    </article>
  );
}
