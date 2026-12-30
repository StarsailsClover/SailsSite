import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowUpRight, LoaderCircle } from "lucide-react";
import TechCollectionCard from "@/tech/TechCollectionCard";
import PostListSkeleton from "@/tech/TechSkeletons";
import {
  listCollections,
  listPosts,
  listTags,
  type CollectionSummary,
  type PostSummary,
  type TagSummary,
} from "@/lib/api";

const PAGE_SIZE = 12;

function dateOf(post: PostSummary) {
  return (post.publishedAt || post.createdAt).slice(0, 10);
}

export default function TechArticles() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const tag = params.get("tag") ?? "";
  const page = Math.max(1, Number(params.get("page") || 1));
  const [posts, setPosts] = useState<PostSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [tags, setTags] = useState<TagSummary[]>([]);
  const [collections, setCollections] = useState<CollectionSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    listTags().then(setTags).catch(() => setTags([]));
    listCollections().then(setCollections).catch(() => setCollections([]));
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    listPosts({ limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE, q, tag })
      .then((data) => {
        if (!active) return;
        setPosts(data.posts);
        setTotal(data.total);
      })
      .catch(() => {
        if (active) setPosts([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, q, tag]);

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const jump = (next: Record<string, string | number | undefined>) => {
    const draft = new URLSearchParams(params);
    for (const [key, value] of Object.entries(next)) {
      if (value === undefined || value === "") draft.delete(key);
      else draft.set(key, String(value));
    }
    setParams(draft, { replace: true });
  };

  return (
    <div className="tech-page">
      <header className="tech-page-head">
        <p className="tech-eyebrow">Articles</p>
        <h1>文章</h1>
        <p>{loading ? "正在载入文章…" : `共 ${total} 篇 · 按发布时间排序`}</p>
      </header>

      {collections.length > 0 && (
        <section className="tech-subsection">
          <h2>文章合集</h2>
          <div
            className={`tech-collection-grid ${
              collections.length === 1 ? "is-single" : ""
            }`}
          >
            {collections.map((collection) => (
              <TechCollectionCard key={collection.id} collection={collection} />
            ))}
          </div>
        </section>
      )}

      <div className="tech-filters" role="group" aria-label="按标签筛选">
        <button
          type="button"
          className={`tech-chip ${tag === "" ? "is-active" : ""}`}
          aria-pressed={tag === ""}
          onClick={() => jump({ tag: undefined, page: undefined })}
        >
          全部
        </button>
        {tags.map((item) => (
          <button
            key={item.name}
            type="button"
            className={`tech-chip ${tag === item.name ? "is-active" : ""}`}
            aria-pressed={tag === item.name}
            onClick={() => jump({ tag: item.name, page: undefined })}
          >
            {item.name}
            <span>{item.count}</span>
          </button>
        ))}
      </div>

      {q && (
        <p className="tech-search-note">
          “{q}” 的搜索结果{loading ? "…" : ` · ${total} 篇`}
          <button type="button" onClick={() => jump({ q: undefined, page: undefined })}>
            清除
          </button>
        </p>
      )}

      {loading ? (
        <PostListSkeleton rows={5} roomy />
      ) : posts.length === 0 ? (
        <div className="tech-empty">
          <strong>
            {q ? `没有找到“${q}”的相关文章。` : "这里还没有文章。"}
          </strong>
          <p>
            {q || tag ? "清除当前筛选后再看看。" : "新文章发布后会出现在这里。"}
          </p>
          {(q || tag) && (
            <button
              type="button"
              className="tech-text-link"
              onClick={() => jump({ q: undefined, tag: undefined, page: undefined })}
            >
              清除筛选
            </button>
          )}
        </div>
      ) : (
        <ul className="tech-post-list is-roomy">
          {posts.map((post) => (
            <li key={post.id}>
              <Link to={`/articles/${encodeURIComponent(post.slug)}`} className="tech-post-row">
                <time dateTime={post.publishedAt || post.createdAt}>{dateOf(post)}</time>
                <span className="tech-post-row-body">
                  <strong>{post.title}</strong>
                  <small>{post.description}</small>
                </span>
                <span className="tech-post-row-tags">
                  {post.tags.slice(0, 2).map((item) => (
                    <span key={item}>{item}</span>
                  ))}
                </span>
                <span className="tech-post-row-minutes">{post.readingMinutes} min</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && (
        <nav className="tech-pagination" aria-label="分页">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => jump({ page: page - 1 })}
          >
            上一页
          </button>
          <span>
            {page} / {pages}
          </span>
          <button
            type="button"
            disabled={page >= pages}
            onClick={() => jump({ page: page + 1 })}
          >
            下一页
          </button>
        </nav>
      )}
    </div>
  );
}

export function TechArchive() {
  const [posts, setPosts] = useState<PostSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    listPosts({ limit: 50 })
      .then((data) => {
        if (active) setPosts(data.posts);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const groups = useMemo(() => {
    const map = new Map<string, PostSummary[]>();
    for (const post of posts) {
      const year = dateOf(post).slice(0, 4);
      const list = map.get(year) ?? [];
      list.push(post);
      map.set(year, list);
    }
    return [...map.entries()].sort((a, b) => Number(b[0]) - Number(a[0]));
  }, [posts]);

  return (
    <div className="tech-page">
      <header className="tech-page-head">
        <p className="tech-eyebrow">Archive</p>
        <h1>归档</h1>
        <p>{loading ? "正在载入归档…" : `${posts.length} 篇文章，按年份排列`}</p>
      </header>
      {loading ? (
        <div className="tech-state">
          <LoaderCircle size={18} className="spin" />
          正在整理…
        </div>
      ) : groups.length === 0 ? (
        <div className="tech-empty">
          <strong>归档还是空的。</strong>
        </div>
      ) : (
        <div className="tech-archive">
          {groups.map(([year, items]) => (
            <section key={year}>
              <header>
                <h2>{year}</h2>
                <span>{items.length} 篇</span>
              </header>
              <ul>
                {items.map((post) => (
                  <li key={post.id}>
                    <Link
                      to={`/articles/${encodeURIComponent(post.slug)}`}
                      className="tech-archive-row"
                    >
                      <time dateTime={dateOf(post)}>{dateOf(post).slice(5)}</time>
                      <span>{post.title}</span>
                      <ArrowUpRight size={13} aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
