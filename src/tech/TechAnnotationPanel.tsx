import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  Github,
  LoaderCircle,
  MessageSquareQuote,
  Send,
  Trash2,
  X,
} from "lucide-react";
import type { AnnotationSelection } from "@/components/MarkdownView";
import {
  createAnnotation,
  createAnnotationMessage,
  deleteAnnotationMessage,
  type AnnotationThread,
  type CommentSessionUser,
} from "@/lib/api";

type PanelMode = "selection" | "thread" | "all";

type CommentSessionState = {
  user: CommentSessionUser | null;
  authConfigured: boolean;
} | null;

function relativeTime(value: string) {
  const diff = Date.now() - new Date(value).getTime();
  const minutes = Math.round(diff / 60_000);
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} 天前`;
  return value.slice(0, 10);
}

function ParticipantStack({ thread }: { thread: AnnotationThread }) {
  const users = Array.from(
    new Map(
      thread.messages.map((message) => [
        message.user.login,
        message.user,
      ]),
    ).values(),
  ).slice(0, 4);
  return (
    <div className="tech-annotation-participants" aria-label="参与者">
      <span className="tech-annotation-avatars">
        {users.map((user) => (
          <img
            key={user.login}
            src={user.avatarUrl}
            alt=""
            width={22}
            height={22}
            loading="lazy"
            decoding="async"
          />
        ))}
      </span>
      <span>
        {thread.participantCount} 人参与 · {thread.messageCount} 条留言
      </span>
    </div>
  );
}

export default function TechAnnotationPanel({
  mode,
  selection,
  thread,
  threads,
  session,
  onClose,
  onOpenThread,
  onThreadUpdated,
  onRefresh,
  onQuoteForComment,
  postSlug,
}: {
  mode: PanelMode;
  selection?: AnnotationSelection | null;
  thread?: AnnotationThread | null;
  threads: AnnotationThread[];
  session: CommentSessionState;
  onClose: () => void;
  onOpenThread: (threadId: string) => void;
  onThreadUpdated: (thread: AnnotationThread) => void;
  onRefresh: () => Promise<void>;
  onQuoteForComment: (thread: AnnotationThread) => void;
  postSlug: string;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setText("");
    setError("");
    setNotice("");
    setCopied(false);
  }, [mode, thread?.id]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  const loginHref = `/api/v1/auth/github/start?returnTo=${encodeURIComponent(
    `${window.location.pathname}${window.location.search}${window.location.hash}`,
  )}`;
  const user = session?.user || null;
  const quote =
    mode === "selection" ? selection?.quote || "" : thread?.quote || "";

  const copyQuote = async () => {
    if (!quote) return;
    try {
      await navigator.clipboard.writeText(quote);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setError("复制失败，请手动选择原文。");
    }
  };

  const submit = async () => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      let updated: AnnotationThread;
      if (mode === "thread" && thread) {
        updated = await createAnnotationMessage(thread.id, body);
      } else if (mode === "selection" && selection) {
        updated = await createAnnotation({
          postSlug,
          quote: selection.quote,
          prefix: selection.prefix,
          suffix: selection.suffix,
          body,
        });
      } else {
        return;
      }
      setText("");
      setNotice("批注已发布。");
      onThreadUpdated(updated);
      if (mode === "selection") onOpenThread(updated.id);
    } catch (reason) {
      const message = reason as { message?: string };
      setError(message?.message || "批注发布失败，请稍后重试。");
    } finally {
      setBusy(false);
    }
  };

  const removeMessage = async (messageId: string) => {
    if (!window.confirm("删除这条批注留言？")) return;
    setBusy(true);
    setError("");
    try {
      await deleteAnnotationMessage(messageId);
      await onRefresh();
    } catch (reason) {
      const message = reason as { message?: string };
      setError(message?.message || "删除失败，请稍后重试。");
    } finally {
      setBusy(false);
    }
  };

  const title =
    mode === "all"
      ? "全部批注"
      : mode === "selection"
        ? "添加批注"
        : "批注";

  return (
    <>
      <button
        type="button"
        className="tech-annotation-backdrop"
        onClick={onClose}
        aria-label="关闭批注面板遮罩"
      />
      <aside
        className="tech-annotation-panel"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header className="tech-annotation-panel-head">
          <div>
            <p className="tech-eyebrow">Annotations</p>
            <h2>{title}</h2>
          </div>
          <button
            type="button"
            className="tech-annotation-close"
            onClick={onClose}
            aria-label="关闭批注面板"
            title="关闭"
          >
            <X size={18} />
          </button>
        </header>

        {mode === "all" ? (
          <div className="tech-annotation-all">
            {threads.length === 0 ? (
              <div className="tech-annotation-empty">
                <MessageSquareQuote size={22} />
                <strong>还没有批注</strong>
                <p>关闭面板后选中正文，即可留下第一条批注。</p>
              </div>
            ) : (
              <ol className="tech-annotation-index">
                {threads.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => onOpenThread(item.id)}
                    >
                      <blockquote>{item.quote}</blockquote>
                      <p>{item.messages[0]?.bodyMarkdown || "批注讨论"}</p>
                      <ParticipantStack thread={item} />
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </div>
        ) : (
          <div className="tech-annotation-panel-body">
            <section className="tech-annotation-quote">
              <div>
                <span>被批注的原文</span>
                <button
                  type="button"
                  onClick={() => void copyQuote()}
                  aria-label="复制被批注的原文"
                  title="复制原文"
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                </button>
              </div>
              <blockquote>{quote}</blockquote>
            </section>

            {thread && <ParticipantStack thread={thread} />}

            {thread && (
              <div className="tech-annotation-thread">
                {thread.messages.map((message) => (
                  <article
                    key={message.id}
                    className="tech-annotation-message"
                  >
                    <img
                      src={message.user.avatarUrl}
                      alt=""
                      width={30}
                      height={30}
                      loading="lazy"
                      decoding="async"
                    />
                    <div>
                      <header>
                        <strong>
                          {message.user.name || message.user.login}
                        </strong>
                        <span>@{message.user.login}</span>
                        <time>{relativeTime(message.createdAt)}</time>
                        {user?.login === message.user.login && (
                          <button
                            type="button"
                            onClick={() => void removeMessage(message.id)}
                            disabled={busy}
                            aria-label="删除这条批注留言"
                            title="删除"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </header>
                      <div
                        className="tech-annotation-message-body markdown-body"
                        dangerouslySetInnerHTML={{
                          __html: message.bodyHtml,
                        }}
                      />
                    </div>
                  </article>
                ))}
              </div>
            )}

            {thread && thread.messageCount > 0 && (
              <button
                type="button"
                className="tech-annotation-quote-comment"
                onClick={() => onQuoteForComment(thread)}
              >
                <MessageSquareQuote size={15} />
                引用这段批注到评论区
              </button>
            )}

            {session === null ? (
              <div className="tech-state">
                <LoaderCircle size={17} className="spin" />
                正在读取 GitHub 登录状态…
              </div>
            ) : !user && !session.authConfigured ? (
              <p className="tech-annotation-unavailable">
                GitHub 批注登录正在配置中。
              </p>
            ) : !user ? (
              <a className="tech-annotation-login" href={loginHref}>
                <Github size={16} />
                使用 GitHub 登录后参与批注
              </a>
            ) : (
              <div className="tech-annotation-composer">
                <textarea
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  rows={4}
                  maxLength={3000}
                  placeholder={
                    thread
                      ? "回复这段批注，支持 Markdown"
                      : "写下你对这段原文的批注，支持 Markdown"
                  }
                  onKeyDown={(event) => {
                    if (
                      (event.metaKey || event.ctrlKey) &&
                      event.key === "Enter"
                    ) {
                      event.preventDefault();
                      void submit();
                    }
                  }}
                />
                <div>
                  <span>{text.length} / 3000</span>
                  <button
                    type="button"
                    onClick={() => void submit()}
                    disabled={busy || !text.trim()}
                  >
                    {busy ? (
                      <LoaderCircle size={14} className="spin" />
                    ) : (
                      <Send size={14} />
                    )}
                    {thread ? "回复批注" : "发布批注"}
                  </button>
                </div>
              </div>
            )}

            {notice && (
              <p className="tech-annotation-notice">{notice}</p>
            )}
            {error && <p className="tech-annotation-error">{error}</p>}
          </div>
        )}
      </aside>
    </>
  );
}
