import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  LoaderCircle,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldOff,
  Trash2,
} from "lucide-react";
import {
  addAdminWikiBlocklist,
  bootstrapAdminWiki,
  getAdminWikiSettings,
  removeAdminWikiBlocklist,
  saveAdminWikiTerms,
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
  const [query, setQuery] = useState("");
  const [newTerm, setNewTerm] = useState("");
  const [newPageTitle, setNewPageTitle] = useState("");
  const [blockedTerm, setBlockedTerm] = useState("");
  const [blockReason, setBlockReason] = useState("常见词，不自动链接");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [dirty, setDirty] = useState(false);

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

  const updatePageTitle = (term: string, pageTitle: string) => {
    setTerms((current) =>
      current.map((item) => (item.term === term ? { ...item, pageTitle } : item)),
    );
    setDirty(true);
  };

  const removeTerm = (term: string) => {
    setTerms((current) => current.filter((item) => item.term !== term));
    setDirty(true);
  };

  const addTerm = () => {
    const term = newTerm.trim();
    const pageTitle = newPageTitle.trim() || term;
    if (!term) return;
    if (terms.some((item) => item.term === term)) {
      onNotice("这个词条已经在词表中。");
      return;
    }
    setTerms((current) => [
      ...current,
      { term, pageTitle, pageId: null, priority: 0 },
    ]);
    setNewTerm("");
    setNewPageTitle("");
    setDirty(true);
  };

  const saveTerms = async () => {
    if (busy) return;
    setBusy("save");
    try {
      setTerms(await saveAdminWikiTerms(csrfToken, terms));
      setDirty(false);
      onNotice("Wiki 词表已保存。");
    } catch (reason) {
      handleFailure(reason, "Wiki 词表保存失败。");
    } finally {
      setBusy("");
    }
  };

  const bootstrap = async () => {
    if (busy) return;
    setBusy("bootstrap");
    try {
      const settings = await bootstrapAdminWiki(csrfToken);
      setTerms(settings.terms);
      setBlocklist(settings.blocklist);
      setDirty(false);
      onNotice(
        `工程词表已同步：${settings.terms.length} 个可用词条${
          settings.missing?.length ? `，${settings.missing.length} 个未匹配` : ""
        }。`,
      );
    } catch (reason) {
      handleFailure(reason, "无法同步中文 Wiki 词表。");
    } finally {
      setBusy("");
    }
  };

  const addBlocklist = async () => {
    const term = blockedTerm.trim();
    if (!term || busy) return;
    setBusy("block");
    try {
      setBlocklist(await addAdminWikiBlocklist(csrfToken, term, blockReason));
      setTerms((current) => current.filter((item) => item.term !== term));
      setBlockedTerm("");
      onNotice(`已禁止自动链接“${term}”。`);
    } catch (reason) {
      handleFailure(reason, "无法添加禁词。");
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
            <strong>禁词表</strong>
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
              加入禁词
            </button>
          </form>
          <div className="studio-feature-list-body">
            {blocklist.length === 0 ? (
              <div className="studio-rail-state">尚未设置禁词</div>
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
                    aria-label={`解除 ${item.term} 的禁词限制`}
                    title="解除禁词"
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

      <section className="studio-feature-editor" aria-label="Wiki 词表">
        <header className="studio-feature-editor-header">
          <div>
            <p>Chinese Wikipedia · Article autolink</p>
            <h2>词条索引</h2>
          </div>
          <div>
            <button
              type="button"
              className="studio-secondary-action"
              disabled={Boolean(busy)}
              onClick={() => void bootstrap()}
            >
              {busy === "bootstrap" ? <LoaderCircle size={15} className="spin" /> : <RefreshCw size={15} />}
              同步工程词表
            </button>
            <button
              type="button"
              className="studio-primary-action"
              disabled={Boolean(busy) || !dirty}
              onClick={() => void saveTerms()}
            >
              {busy === "save" ? <LoaderCircle size={15} className="spin" /> : <Save size={15} />}
              保存词表
            </button>
          </div>
        </header>

        <div className="studio-wiki-toolbar">
          <label className="studio-wiki-search">
            <Search size={14} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索锚文本或 Wiki 标题"
            />
          </label>
          <span>{filteredTerms.length} / {terms.length} 条</span>
        </div>

        <form
          className="studio-wiki-add"
          onSubmit={(event) => {
            event.preventDefault();
            addTerm();
          }}
        >
          <input
            value={newTerm}
            onChange={(event) => setNewTerm(event.target.value)}
            placeholder="正文中出现的词"
            aria-label="新词条锚文本"
          />
          <input
            value={newPageTitle}
            onChange={(event) => setNewPageTitle(event.target.value)}
            placeholder="中文维基条目名（留空则同名）"
            aria-label="中文维基条目名"
          />
          <button type="submit" className="studio-secondary-action" disabled={!newTerm.trim()}>
            <Plus size={14} />
            添加
          </button>
        </form>

        {loading ? (
          <div className="studio-wiki-state">
            <LoaderCircle size={18} className="spin" />
            正在读取词表
          </div>
        ) : (
          <div className="studio-wiki-terms">
            <div className="studio-wiki-term-head">
              <span>正文词条</span>
              <span>中文维基标题</span>
              <span>操作</span>
            </div>
            {filteredTerms.map((item) => (
              <div className="studio-wiki-term-row" key={item.term}>
                <strong>{item.term}</strong>
                <input
                  value={item.pageTitle}
                  onChange={(event) => updatePageTitle(item.term, event.target.value)}
                  aria-label={`${item.term} 对应的中文维基标题`}
                />
                <button
                  type="button"
                  onClick={() => removeTerm(item.term)}
                  aria-label={`从词表移除 ${item.term}`}
                  title="从词表移除"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            {filteredTerms.length === 0 && (
              <div className="studio-wiki-state">
                <BookOpen size={18} />
                没有匹配的词条
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
