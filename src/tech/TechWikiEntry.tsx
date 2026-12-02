import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowUpRight,
  BookMarked,
  LoaderCircle,
} from "lucide-react";
import { getWikiEntry, proxyWikiImage, type WikiEntry } from "@/lib/api";

export default function TechWikiEntry() {
  const { title = "" } = useParams();
  const [entry, setEntry] = useState<WikiEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    getWikiEntry(title)
      .then((data) => {
        if (!active) return;
        setEntry(data);
        document.title = `${data.displayTitle} · Wiki`;
      })
      .catch(() => {
        if (!active) return;
        setEntry(null);
        setError("这个词条暂时无法读取，可能是上游百科不可用。");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [title]);

  const paragraphs = useMemo(
    () =>
      (entry?.extract || "")
        .split(/\n{2,}/)
        .map((item) => item.trim())
        .filter(Boolean),
    [entry],
  );

  if (loading) {
    return (
      <div className="tech-state">
        <LoaderCircle size={18} className="spin" />
        正在读取词条…
      </div>
    );
  }

  if (!entry) {
    return (
      <div className="tech-page">
        <div className="tech-empty">
          <strong>{error}</strong>
          <Link className="tech-text-link" to="/wiki">
            <ArrowLeft size={14} />
            返回 Wiki 索引
          </Link>
        </div>
      </div>
    );
  }

  return (
    <article className="tech-wiki-entry">
      <header className="tech-wiki-entry-head">
        <div className="tech-wiki-entry-kicker">
          <Link to="/wiki">
            <ArrowLeft size={14} />
            Wiki 索引
          </Link>
          <span>中文维基百科 · 站内缓存</span>
        </div>
        <p className="tech-eyebrow">Knowledge Entry</p>
        <h1>{entry.displayTitle}</h1>
        {entry.description && <p>{entry.description}</p>}
      </header>

      <div className="tech-wiki-entry-layout">
        <div className="tech-wiki-entry-copy">
          <div className="tech-wiki-entry-mark">
            <BookMarked size={18} />
            <span>{entry.pageTitle}</span>
          </div>
          {paragraphs.length > 0 ? (
            paragraphs.map((paragraph, index) => (
              <p key={`${index}-${paragraph.slice(0, 12)}`}>{paragraph}</p>
            ))
          ) : (
            <p>该词条暂时没有可展示的摘要。</p>
          )}
        </div>

        <aside className="tech-wiki-entry-source">
          {entry.thumbnailUrl && (
            <img
              src={proxyWikiImage(entry.thumbnailUrl)}
              alt=""
              loading="eager"
              onError={(event) => {
                event.currentTarget.style.display = "none";
              }}
            />
          )}
          <span>Source</span>
          <strong>中文维基百科</strong>
          <p>
            摘要缓存来自中文维基百科，内容许可为 {entry.licenseName}。
            完整条目、编辑历史与引用请前往来源页查看。
          </p>
          <a href={entry.sourceUrl} target="_blank" rel="noreferrer">
            打开原始条目
            <ArrowUpRight size={14} />
          </a>
          <a href={entry.licenseUrl} target="_blank" rel="noreferrer">
            {entry.licenseName}
            <ArrowUpRight size={14} />
          </a>
        </aside>
      </div>
    </article>
  );
}
