import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, GitBranch, LoaderCircle, Star } from "lucide-react";
import {
  getGitHubOverview,
  listCollections,
  listPosts,
  listTags,
  type CollectionSummary,
  type GitHubOverview,
  type PostSummary,
  type TagSummary,
} from "@/lib/api";

function formatDate(value: string | null) {
  if (!value) return "未发布";
  return value.slice(0, 10);
}

export default function TechHome() {
  const [posts, setPosts] = useState<PostSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [tags, setTags] = useState<TagSummary[]>([]);
  const [collections, setCollections] = useState<CollectionSummary[]>([]);
  const [github, setGithub] = useState<GitHubOverview | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      listPosts({ limit: 8 }),
      listTags(),
      listCollections(),
      getGitHubOverview(),
    ])
      .then(([postResult, tagResult, collectionResult, githubResult]) => {
        if (!active) return;
        if (postResult.status === "fulfilled") {
          setPosts(postResult.value.posts);
          setTotal(postResult.value.total);
        }
        if (tagResult.status === "fulfilled") setTags(tagResult.value);
        if (collectionResult.status === "fulfilled") setCollections(collectionResult.value);
        if (githubResult.status === "fulfilled") setGithub(githubResult.value);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const repos = (github?.repos ?? []).slice(0, 4);
  const years = new Set(
    posts.map((post) => (post.publishedAt || post.createdAt).slice(0, 4)),
  );

  return (
    <div className="tech-home">
      <section className="tech-hero">
        <p className="tech-eyebrow">Sail's Tech. Blog / 工程笔记</p>
        <h1>
          把复杂的系统
          <br />
          拆成可以验证的事实。
        </h1>
        <p className="tech-hero-lead">
          这里记录我的工程实践：逆向分析、协议与内核、Web 与基础设施，
          也写那些踩过的坑和它们最终被证明的样子。
        </p>
        <div className="tech-hero-actions">
          <Link className="tech-button tech-button-primary" to="/articles">
            阅读文章
            <ArrowUpRight size={15} />
          </Link>
          <Link className="tech-button" to="/about">
            关于我
          </Link>
        </div>
        <dl className="tech-stats">
          <div>
            <dt>文章</dt>
            <dd>{total}</dd>
          </div>
          <div>
            <dt>标签</dt>
            <dd>{tags.length}</dd>
          </div>
          <div>
            <dt>年份</dt>
            <dd>{years.size || 1}</dd>
          </div>
          <div>
            <dt>公开仓库</dt>
            <dd>{github?.profile?.publicRepos ?? "—"}</dd>
          </div>
        </dl>
      </section>

      <section className="tech-section">
        <header className="tech-section-head">
          <div>
            <p className="tech-eyebrow">Latest</p>
            <h2>最近文章</h2>
          </div>
          <Link className="tech-text-link" to="/articles">
            查看全部
            <ArrowUpRight size={14} />
          </Link>
        </header>

        {loading && (
          <div className="tech-state">
            <LoaderCircle size={18} className="spin" />
            正在读取文章…
          </div>
        )}
        {!loading && posts.length === 0 && (
          <div className="tech-empty">
            <strong>还没有公开文章。</strong>
            <p>在 sails-gg.oxygenai.top 的编辑器里写下第一篇技术笔记，发布后会出现在这里。</p>
          </div>
        )}
        <ul className="tech-post-list">
          {posts.map((post) => (
            <li key={post.id}>
              <Link to={`/articles/${encodeURIComponent(post.slug)}`} className="tech-post-row">
                <time>{formatDate(post.publishedAt)}</time>
                <span className="tech-post-row-body">
                  <strong>{post.title}</strong>
                  <small>{post.description}</small>
                </span>
                <span className="tech-post-row-tags">
                  {post.tags.slice(0, 2).map((tag) => (
                    <span key={tag}>{tag}</span>
                  ))}
                </span>
                <span className="tech-post-row-minutes">{post.readingMinutes} min</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {collections.length > 0 && (
        <section className="tech-section">
          <header className="tech-section-head">
            <div>
              <p className="tech-eyebrow">Research</p>
              <h2>研究线与系列</h2>
            </div>
          </header>
          <div className="tech-collection-grid">
            {collections.slice(0, 4).map((collection) => (
              <Link
                key={collection.id}
                to={`/works#${encodeURIComponent(collection.slug)}`}
                className="tech-collection-card"
              >
                <span>{collection.postCount} 篇</span>
                <strong>{collection.title}</strong>
                <p>{collection.description || "尚未写下系列简介。"}</p>
              </Link>
            ))}
          </div>
        </section>
      )}

      {repos.length > 0 && (
        <section className="tech-section">
          <header className="tech-section-head">
            <div>
              <p className="tech-eyebrow">Toolbox</p>
              <h2>常用仓库</h2>
            </div>
            <a className="tech-text-link" href="https://github.com/StarsailsClover" target="_blank" rel="noreferrer">
              GitHub
              <ArrowUpRight size={14} />
            </a>
          </header>
          <div className="tech-repo-grid">
            {repos.map((repo) => (
              <a key={repo.id} href={repo.html_url} target="_blank" rel="noreferrer" className="tech-repo-card">
                <span className="tech-repo-name">
                  <GitBranch size={14} />
                  {repo.name}
                </span>
                <p>{repo.description || "暂无简介"}</p>
                <span className="tech-repo-meta">
                  <span>{repo.language || "—"}</span>
                  <span>
                    <Star size={12} /> {repo.stargazers_count}
                  </span>
                </span>
              </a>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
