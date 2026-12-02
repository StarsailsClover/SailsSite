import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BookMarked, LoaderCircle, Search } from "lucide-react";
import { listWikiTerms, type WikiTerm } from "@/lib/api";

export default function TechWikiIndex() {
  const [terms, setTerms] = useState<WikiTerm[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Wiki · Sails's Tech. Blog";
    listWikiTerms()
      .then(setTerms)
      .catch(() => setError("Wiki 词条暂时无法读取。"))
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    const value = query.trim().toLocaleLowerCase("zh-CN");
    if (!value) return terms;
    return terms.filter(
      (item) =>
        item.term.toLocaleLowerCase("zh-CN").includes(value) ||
        item.pageTitle.toLocaleLowerCase("zh-CN").includes(value),
    );
  }, [query, terms]);

  return (
    <div className="tech-page tech-wiki-index">
      <header className="tech-page-head">
        <p className="tech-eyebrow">Chinese Wikipedia / Internal Index</p>
        <h1>Wiki</h1>
        <p>
          正文识别到的中文维基主题会收进这里。内容缓存自维基百科，并按
          CC BY-SA 4.0 标注来源。
        </p>
      </header>

      <div className="tech-wiki-index-tools">
        <label>
          <Search size={15} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索词条"
            aria-label="搜索词条"
          />
        </label>
        <span>{filtered.length} / {terms.length}</span>
      </div>

      {loading ? (
        <div className="tech-state">
          <LoaderCircle size={18} className="spin" />
          正在读取词条…
        </div>
      ) : error ? (
        <div className="tech-empty">
          <strong>{error}</strong>
        </div>
      ) : filtered.length === 0 ? (
        <div className="tech-empty">
          <strong>还没有匹配的词条。</strong>
        </div>
      ) : (
        <div className="tech-wiki-grid">
          {filtered.map((item) => (
            <Link
              key={`${item.term}:${item.pageTitle}`}
              to={`/wiki/${encodeURIComponent(item.pageTitle)}`}
              className="tech-wiki-card"
            >
              <span>
                <BookMarked size={15} />
              </span>
              <strong>{item.term}</strong>
              <small>
                {item.pageTitle}
                {item.postCount ? ` · ${item.postCount} 篇文章` : ""}
              </small>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
