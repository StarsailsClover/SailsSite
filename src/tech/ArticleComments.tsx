import { useCallback, useEffect, useState } from "react";
import {
  Github,
  LoaderCircle,
  LogOut,
  MessageSquareQuote,
  Send,
  Trash2,
  X,
} from "lucide-react";
import {
  createComment,
  deleteComment,
  listComments,
  logoutCommentSession,
  type ArticleComment,
  type CommentSessionUser,
} from "@/lib/api";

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

type CommentSessionState = {
  user: CommentSessionUser | null;
  authConfigured: boolean;
} | null;

export default function ArticleComments({
  postSlug,
  session,
  onSessionChange,
  annotationQuote,
  onClearAnnotationQuote,
  onOpenAnnotation,
}: {
  postSlug: string;
  session: CommentSessionState;
  onSessionChange: (next: CommentSessionState) => void;
  annotationQuote: { threadId: string; quote: string } | null;
  onClearAnnotationQuote: () => void;
  onOpenAnnotation: (threadId: string) => void;
}) {
  const [comments, setComments] = useState<ArticleComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    const items = await listComments(postSlug);
    setComments(items);
  }, [postSlug]);

  useEffect(() => {
    setLoading(true);
    refresh()
      .catch(() => setError("评论暂时无法读取。"))
      .finally(() => setLoading(false));
  }, [refresh]);

  const user = session?.user || null;
  const authConfigured = session?.authConfigured ?? true;

  const submit = async () => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const comment = await createComment({
        postSlug,
        body,
        annotationThreadId: annotationQuote?.threadId || null,
      });
      setText("");
      onClearAnnotationQuote();
      if (comment.status === "pending") {
        setNotice("首条评论已提交，审核通过后会公开显示。");
      } else {
        setNotice("评论已发布。");
      }
      await refresh();
    } catch (reason) {
      const message = reason as { message?: string };
      setError(message?.message || "评论发送失败，请稍后重试。");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (comment: ArticleComment) => {
    if (!window.confirm("删除这条评论？")) return;
    try {
      await deleteComment(comment.id);
      await refresh();
    } catch {
      setError("删除失败，请稍后重试。");
    }
  };

  const loginHref = `/api/v1/auth/github/start?returnTo=${encodeURIComponent(
    `${window.location.pathname}${window.location.search}${window.location.hash}`,
  )}`;

  return (
    <section
      id="article-comments"
      className="article-comments"
      aria-label="评论"
    >
      <header className="article-comments-head">
        <div>
          <p className="tech-eyebrow">Comments</p>
          <h2>讨论</h2>
        </div>
        {user && (
          <div className="article-comments-user">
            <img src={user.avatarUrl} alt="" width={26} height={26} loading="lazy" decoding="async" />
            <span>@{user.login}</span>
            <button
              type="button"
              onClick={async () => {
                await logoutCommentSession().catch(() => undefined);
                onSessionChange(
                  session
                    ? { ...session, user: null }
                    : { user: null, authConfigured },
                );
              }}
              aria-label="退出评论登录"
              title="退出评论登录"
            >
              <LogOut size={14} />
            </button>
          </div>
        )}
      </header>

      {!user && authConfigured && (
        <a className="article-comments-login" href={loginHref}>
          <Github size={16} />
          使用 GitHub 登录后评论
        </a>
      )}
      {!user && !authConfigured && (
        <p className="article-comments-unavailable">
          GitHub 评论登录正在配置中，现有评论仍可正常阅读。
        </p>
      )}

      {annotationQuote && (
        <div className="article-comment-quote">
          <MessageSquareQuote size={15} aria-hidden="true" />
          <div>
            <span>正在引用批注</span>
            <blockquote>{annotationQuote.quote}</blockquote>
          </div>
          <button
            type="button"
            onClick={onClearAnnotationQuote}
            aria-label="取消引用批注"
            title="取消引用"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {user && (
        <div className="article-comment-composer">
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="写下你的看法，支持 Markdown"
            rows={4}
            maxLength={5000}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                event.preventDefault();
                void submit();
              }
            }}
          />
          <div className="article-comment-composer-foot">
            <span>{text.length} / 5000</span>
            <button type="button" onClick={() => void submit()} disabled={busy || !text.trim()}>
              {busy ? <LoaderCircle size={14} className="spin" /> : <Send size={14} />}
              发表评论
            </button>
          </div>
        </div>
      )}

      {notice && <p className="article-comments-notice">{notice}</p>}
      {error && <p className="article-comments-error">{error}</p>}

      {loading ? (
        <div className="tech-state">
          <LoaderCircle size={18} className="spin" />
          正在读取评论…
        </div>
      ) : comments.length === 0 ? (
        <p className="article-comments-empty">还没有评论，欢迎留下第一条。</p>
      ) : (
        <ul className="article-comment-list">
          {comments.map((comment) => (
            <li key={comment.id}>
              <img src={comment.user.avatarUrl} alt="" width={32} height={32} loading="lazy" decoding="async" />
              <div className="article-comment-body">
                <div className="article-comment-meta">
                  <strong>{comment.user.name}</strong>
                  <span>@{comment.user.login}</span>
                  <time>{relativeTime(comment.createdAt)}</time>
                  {user?.login === comment.user.login && (
                    <button
                      type="button"
                      onClick={() => void remove(comment)}
                      aria-label="删除评论"
                      title="删除评论"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
                <div
                  className="article-comment-text markdown-body"
                  dangerouslySetInnerHTML={{ __html: comment.bodyHtml }}
                />
                {comment.annotationQuote && (
                  <button
                    type="button"
                    className="article-comment-annotation-quote"
                    onClick={() => {
                      if (comment.annotationThreadId) {
                        onOpenAnnotation(comment.annotationThreadId);
                      }
                    }}
                  >
                    <span>引用批注</span>
                    <blockquote>{comment.annotationQuote}</blockquote>
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
