import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, LoaderCircle, PenLine } from "lucide-react";
import MarkdownView from "@/components/MarkdownView";
import { getPost, listPosts, type Post, type PostSummary } from "@/lib/api";

type TocItem = { id: string; text: string; level: number };

export default function TechArticle() {
  const { slug = "" } = useParams();
  const [post, setPost] = useState<Post | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [neighbours, setNeighbours] = useState<{ prev?: PostSummary; next?: PostSummary }>({});
  const [toc, setToc] = useState<TocItem[]>([]);
  const [activeId, setActiveId] = useState("");
  const [progress, setProgress] = useState(0);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setToc([]);
    setActiveId("");
    getPost(slug)
      .then((data) => {
        if (!active) return;
        setPost(data);
        document.title = `${data.title} · Sail's Tech. Blog`;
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
  }, [slug]);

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
      headings.forEach((heading) => observer.observe(heading));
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
        <Link className="tech-back-link" to="/articles">
          <ArrowLeft size={14} />
          全部文章
        </Link>
        <p className="tech-eyebrow">
          {published} · {post.readingMinutes} min read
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
          <a
            className="tech-text-link"
            href="https://sails-gg.oxygenai.top"
            target="_blank"
            rel="noreferrer"
          >
            <PenLine size={13} />
            在编辑器中打开
          </a>
        </div>
      </header>

      <div className="tech-article-layout">
        <div ref={bodyRef} className="tech-article-body">
          <MarkdownView source={post.bodyMarkdown} />
        </div>
        {toc.length > 1 && (
          <aside className="tech-toc" aria-label="目录">
            <p>目录</p>
            <ol>
              {toc.map((item) => (
                <li key={item.id} className={`level-${item.level} ${activeId === item.id ? "is-active" : ""}`}>
                  <a href={`#${item.id}`}>{item.text}</a>
                </li>
              ))}
            </ol>
          </aside>
        )}
      </div>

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
    </article>
  );
}
