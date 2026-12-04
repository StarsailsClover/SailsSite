import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowUpRight, GitBranch, LoaderCircle, Star } from "lucide-react";
import {
  getGitHubOverview,
  getTagDetail,
  listCollections,
  listTags,
  type CollectionSummary,
  type GitHubOverview,
  type TagDetail,
  type TagSummary,
} from "@/lib/api";

export function TechTags() {
  const [tags, setTags] = useState<TagSummary[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    listTags()
      .then(setTags)
      .catch(() => setTags([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="tech-page">
      <header className="tech-page-head">
        <p className="tech-eyebrow">Tags</p>
        <h1>标签</h1>
        <p>{tags.length} 个标签，按文章数量排序</p>
      </header>
      {loading ? (
        <div className="tech-state">
          <LoaderCircle size={18} className="spin" />
          正在读取…
        </div>
      ) : (
        <div className="tech-tag-grid">
          {[...tags]
            .sort((a, b) => b.count - a.count)
            .map((tag) => (
              <Link key={tag.name} to={`/tags/${encodeURIComponent(tag.name)}`} className="tech-tag-card">
                <span>{tag.name}</span>
                <small>{tag.count} 篇</small>
              </Link>
            ))}
        </div>
      )}
    </div>
  );
}

export function TechTagDetail() {
  const { tag = "" } = useParams();
  const [detail, setDetail] = useState<TagDetail | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getTagDetail(tag)
      .then((data) => {
        if (active) setDetail(data);
      })
      .catch(() => {
        if (active) setDetail(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tag]);

  return (
    <div className="tech-page">
      <header className="tech-page-head">
        <p className="tech-eyebrow">Tag</p>
        <h1>{tag}</h1>
        <p>{detail ? `${detail.count} 篇文章` : "标签"}</p>
      </header>
      {loading ? (
        <div className="tech-state">
          <LoaderCircle size={18} className="spin" />
          正在读取…
        </div>
      ) : !detail ? (
        <div className="tech-empty">
          <strong>没有找到这个标签。</strong>
          <Link className="tech-text-link" to="/tags">
            返回全部标签
          </Link>
        </div>
      ) : (
        <ul className="tech-post-list is-roomy">
          {detail.posts.map((post) => (
            <li key={post.id}>
              <Link to={`/articles/${encodeURIComponent(post.slug)}`} className="tech-post-row">
                <time>{(post.publishedAt || post.createdAt).slice(0, 10)}</time>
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
    </div>
  );
}

export function TechWorks() {
  const [collections, setCollections] = useState<CollectionSummary[]>([]);
  const [github, setGithub] = useState<GitHubOverview | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.allSettled([listCollections(), getGitHubOverview()])
      .then(([collectionResult, githubResult]) => {
        if (collectionResult.status === "fulfilled") setCollections(collectionResult.value);
        if (githubResult.status === "fulfilled") setGithub(githubResult.value);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="tech-page">
      <header className="tech-page-head">
        <p className="tech-eyebrow">Works</p>
        <h1>作品与研究</h1>
        <p>长期维护的项目、研究线，以及它们对应的文章。</p>
      </header>

      {loading ? (
        <div className="tech-state">
          <LoaderCircle size={18} className="spin" />
          正在读取…
        </div>
      ) : (
        <>
          {collections.length > 0 && (
            <section className="tech-subsection">
              <h2>研究系列</h2>
              <div className="tech-collection-grid">
                {collections.map((collection) => (
                  <Link
                    key={collection.id}
                    id={collection.slug}
                    className="tech-collection-card"
                    to={`/collections/${encodeURIComponent(collection.slug)}`}
                  >
                    <span>{collection.postCount} 篇</span>
                    <strong>{collection.title}</strong>
                    <p>{collection.description || "尚未写下系列简介。"}</p>
                    <span className="tech-text-link">
                      查看合集
                      <ArrowUpRight size={13} />
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          <section className="tech-subsection">
            <h2>仓库</h2>
            <div className="tech-repo-grid">
              {(github?.repos ?? []).slice(0, 12).map((repo) => (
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
        </>
      )}
    </div>
  );
}

export function TechAbout() {
  return (
    <div className="tech-page tech-about">
      <header className="tech-page-head">
        <p className="tech-eyebrow">About</p>
        <h1>Sails's Tech.</h1>
      </header>
      <div className="tech-prose">
        <p>
          我是泽川（StarsailsClover），高中在读，日常在做工程与逆向：
          从 Minecraft 客户端与协议，到账号、支付、邮件这些真实在跑的系统。
          这个博客记录的是一手验证过的结论，而不是二手转述。
        </p>
        <h2>关注方向</h2>
        <ul>
          <li>逆向工程：Java / 原生客户端、混淆还原、协议重放与验证</li>
          <li>网络与协议：QUIC 多路径、SOCKS5 隧道、可观测性与失败注入</li>
          <li>基础设施：Linux 运维、Nginx / SQLite / Node 服务、发布与回滚</li>
          <li>产品工程：React 18 + 原生 CSS 的长期可维护界面</li>
        </ul>
        <h2>关于这个站</h2>
        <p>
          技术博客运行在 <code>sails.oxygenai.top</code>；个人写作与音乐在{" "}
          <a href="https://sails.primaai.top">sails.primaai.top</a>。
          全站共用一套 Node + SQLite 内容内核，按域名区分频道，文章通过同一套编辑器发布。
        </p>
        <h2>联系</h2>
        <ul>
          <li>
            GitHub：
            <a href="https://github.com/StarsailsClover" target="_blank" rel="noreferrer">
              StarsailsClover
            </a>
          </li>
          <li>
            X：
            <a href="https://x.com/sailshuang_" target="_blank" rel="noreferrer">
              @sailshuang_
            </a>
          </li>
        </ul>
      </div>
    </div>
  );
}
