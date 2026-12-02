import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  LoaderCircle,
  RefreshCw,
  Search,
  ShieldOff,
  Trash2,
} from "lucide-react";
import {
  addAdminWikiBlocklist,
  getAdminWikiSettings,
  removeAdminWikiBlocklist,
  scanAdminWiki,
  type AdminWikiSettings,
  type ApiError,
  type WikiBlocklistEntry,
  type WikiTerm,
} from "@/lib/api";

export default function StudioWiki({
  csrfToken,
  onNotice,
  onExpired,
}: {
  csrfToken: string;
  onNotice: (message: string) => void;
  onExpired: () => void;
}) {
  const [terms, setTerms] = useState<WikiTerm[]>([]);
  const [blocklist, setBlocklist] = useState<WikiBlocklistEntry[]>([]);
  const [summary, setSummary] = useState<AdminWikiSettings["summary"]>();
  const [query, setQuery] = useState("");
  const [blockedTerm, setBlockedTerm] = useState("");
  const [blockReason, setBlockReason] = useState("常见词，不自动链接");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");

  const handleFailure = useCallback(
    (reason: unknown, fallback: string) => {
      if (reason instanceof Error && "status" in reason && (reason as ApiError).status === 401) {
        onExpired();
        return;
      }
      onNotice(reason instanceof Error ? reason.message || fallback : fallback);
    },
    [onExpired, onNotice],
  );

  useEffect(() => {
    getAdminWikiSettings(csrfToken)
      .then((settings) => {
        setTerms(settings.terms);
        setBlocklist(settings.blocklist);
      })
      .catch((reason) => handleFailure(reason, "Wiki 词表暂时无法读取。"))
      .finally(() => setLoading(false));
  }, [csrfToken, handleFailure]);

  const filteredTerms = useMemo(() => {
    const value = query.trim().toLowerCase();
    if (!value) return terms;
    return terms.filter(
      (item) =>
        item.term.toLowerCase().includes(value) ||
        item.pageTitle.toLowerCase().includes(value),
    );
  }, [query, terms]);

  const scan = async () => {
    if (busy) return;
    setBusy("scan");
    try {
      const settings = await scanAdminWiki(csrfToken);
      setTerms(settings.terms);
      setBlocklist(settings.blocklist);
      setSummary(settings.summary);
      onNotice(
        `词条扫描完成：检查 ${settings.summary?.scanned || 0} 篇，写入 ${
          settings.summary?.links || 0
        } 个链接。`,
      );
    } catch (reason) {
      handleFailure(reason, "无法扫描 Wiki 词条。");
    } finally {
      setBusy("");
    }
  };

  const addBlocklist = async (term = blockedTerm, reason = blockReason) => {
    const value = term.trim();
    if (!value || busy) return;
    setBusy(`block:${value}`);
    try {
      setBlocklist(await addAdminWikiBlocklist(csrfToken, value, reason));
      setTerms((current) => current.filter((item) => item.term !== value));
      if (term === blockedTerm) setBlockedTerm("");
      onNotice(`已禁止自动链接“${value}”。`);
    } catch (failure) {
      handleFailure(failure, "无法添加禁词。");
    } finally {
      setBusy("");
    }
  };

  const removeBlocklist = async (term: string) => {
    if (busy) return;
    setBusy(`unblock:${term}`);
    try {
      setBlocklist(await removeAdminWikiBlocklist(csrfToken, term));
      const settings = await getAdminWikiSettings(csrfToken);
      setTerms(settings.terms);
      onNotice(`已解除“${term}”的禁词限制。`);
    } catch (reason) {
      handleFailure(reason, "无法解除禁词。");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="studio-feature studio-wiki-page">
      <section className="studio-feature-list" aria-label="Wiki 禁词">
        <header>
          <div>
            <span>Autolink Guard</span>
            <strong>禁用词库</strong>
          </div>
          <ShieldOff size={18} />
        </header>
        <div className="studio-wiki-blocklist">
          <form
            className="studio-wiki-block-form"
            onSubmit={(event) => {
              event.preventDefault();
              void addBlocklist();
            }}
          >
            <input
              value={blockedTerm}
              onChange={(event) => setBlockedTerm(event.target.value)}
              placeholder="禁止自动链接的词"
              aria-label="禁止自动链接的词"
            />
            <input
              value={blockReason}
              onChange={(event) => setBlockReason(event.target.value)}
              placeholder="原因"
              aria-label="禁止原因"
            />
            <button type="submit" className="studio-secondary-action" disabled={!blockedTerm.trim() || Boolean(busy)}>
              <ShieldOff size={14} />
              加入禁用词
            </button>
          </form>
          <div className="studio-feature-list-body">
            {blocklist.length === 0 ? (
              <div className="studio-rail-state">尚未设置禁用词</div>
            ) : (
              blocklist.map((item) => (
                <div key={item.term} className="studio-wiki-block-row">
                  <span>
                    <strong>{item.term}</strong>
                    <small>{item.reason || "常见词保护"}</small>
                  </span>
                  <button
                    type="button"
                    onClick={() => void removeBlocklist(item.term)}
                    disabled={Boolean(busy)}
                    aria-label={`解除 ${item.term} 的禁用词限制`}
                    title="解除禁用词"
                  >
                    {busy === `unblock:${item.term}` ? (
                      <LoaderCircle size={14} className="spin" />
                    ) : (
                      <Trash2 size={14} />
                    )}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      <section className="studio-feature-editor" aria-label="自动识别词条">
        <header className="studio-feature-editor-header">
          <div>
            <p>Chinese Wikipedia · Denylist filtered</p>
            <h2>自动识别词条</h2>
          </div>
          <div>
            <button
              type="button"
              className="studio-primary-action"
              disabled={Boolean(busy)}
              onClick={() => void scan()}
            >
              {busy === "scan" ? <LoaderCircle size={15} className="spin" /> : <RefreshCw size={15} />}
              扫描文章变更
            </button>
          </div>
        </header>

        {summary && (
          <div className="studio-wiki-scan-note">
            本次检查 {summary.scanned} 篇、候选 {summary.candidates} 个，解析{" "}
            {summary.resolved} 个，最终写入 {summary.links} 个链接。
            {summary.llmEnabled
              ? ` 其中 LLM 识别 ${summary.llmExtracted || 0} 个、解析 ${
                  summary.llmResolved || 0
                } 个、入选 ${summary.llmLinks || 0} 个。`
              : " 当前使用词表匹配，LLM 识别未配置。"}
          </div>
        )}

        <div className="studio-wiki-toolbar">
          <label className="studio-wiki-search">
            <Search size={14} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索正文词条或规范标题"
            />
          </label>
          <span>{filteredTerms.length} / {terms.length} 条</span>
        </div>

        {loading ? (
          <div className="studio-wiki-state">
            <LoaderCircle size={18} className="spin" />
            正在读取词表
          </div>
        ) : (
          <div className="studio-wiki-terms">
            <div className="studio-wiki-term-head">
              <span>正文词条</span>
              <span>中文维基规范标题</span>
              <span>操作</span>
            </div>
            {filteredTerms.map((item) => (
              <div className="studio-wiki-term-row" key={item.term}>
                <strong>
                  {item.term}
                  {item.postCount ? <small>{item.postCount} 篇</small> : null}
                </strong>
                <span className="studio-wiki-page-title">{item.pageTitle}</span>
                <button
                  type="button"
                  onClick={() => void addBlocklist(item.term, "后台禁用自动链接")}
                  disabled={Boolean(busy)}
                  aria-label={`禁止自动链接 ${item.term}`}
                  title="加入禁用词库"
                >
                  <ShieldOff size={14} />
                </button>
              </div>
            ))}
            {filteredTerms.length === 0 && (
              <div className="studio-wiki-state">
                <BookOpen size={18} />
                没有匹配的自动词条
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
