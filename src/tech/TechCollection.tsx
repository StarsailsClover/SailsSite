import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ArrowUpRight, LoaderCircle } from "lucide-react";
import {
  ApiError,
  getCollection,
  type CollectionDetail,
} from "@/lib/api";

function formatDate(value: string | null) {
  return value ? value.slice(0, 10) : "未发布";
}

export default function TechCollection() {
  const { slug = "" } = useParams();
  const [detail, setDetail] = useState<CollectionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    getCollection(slug)
      .then((value) => {
        if (!active) return;
        setDetail(value);
        document.title = `${value.collection.title} · Sails's Tech. Blog`;
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setDetail(null);
        setError(
          reason instanceof ApiError && reason.status === 404
            ? "这个合集不存在，或者尚未公开。"
            : "合集暂时无法读取。",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  if (loading) {
    return (
      <div className="tech-state">
        <LoaderCircle size={18} className="spin" />
        正在读取合集…
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="tech-page">
        <div className="tech-empty">
          <strong>{error}</strong>
          <Link className="tech-text-link" to="/works">
            返回作品与研究
          </Link>
        </div>
      </div>
    );
  }

  const { collection, posts } = detail;
  return (
    <div className="tech-page tech-collection-page">
      <Link className="tech-back-link" to="/works">
        <ArrowLeft size={14} />
        返回作品与研究
      </Link>

      <header className="tech-page-head tech-collection-head">
        <p className="tech-eyebrow">Collection</p>
        <h1>{collection.title}</h1>
        <p>{collection.description || "这个合集还没有简介。"}</p>
        <div className="tech-collection-page-meta">
          <span>{collection.postCount} 篇文章</span>
          <span>
            {collection.sortOrder === "oldest" ? "旧篇在上" : "新篇在上"}
          </span>
          <span>更新于 {collection.updatedAt.slice(0, 10)}</span>
        </div>
      </header>

      {collection.coverUrl && (
        <figure className="tech-collection-cover">
          <img
            src={collection.coverUrl}
            alt=""
            width={1200}
            height={630}
            loading="lazy"
            decoding="async"
          />
        </figure>
      )}

      {posts.length === 0 ? (
        <div className="tech-empty">
          <strong>合集中还没有公开文章。</strong>
        </div>
      ) : (
        <ul className="tech-post-list is-roomy">
          {posts.map((post) => (
            <li key={post.id}>
              <Link
                to={`/articles/${encodeURIComponent(post.slug)}`}
                className="tech-post-row"
              >
                <time dateTime={post.publishedAt || post.createdAt}>
                  {formatDate(post.publishedAt || post.createdAt)}
                </time>
                <span className="tech-post-row-body">
                  <strong>{post.title}</strong>
                  <small>{post.description}</small>
                </span>
                <span className="tech-post-row-tags">
                  {post.tags.slice(0, 2).map((tag) => (
                    <span key={tag}>{tag}</span>
                  ))}
                </span>
                <span className="tech-post-row-minutes">
                  {post.readingMinutes} min
                  <ArrowUpRight size={12} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
