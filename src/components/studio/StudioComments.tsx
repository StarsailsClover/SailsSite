import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  CircleSlash,
  Eye,
  EyeOff,
  LoaderCircle,
  MessageSquare,
  ShieldBan,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import {
  listAdminComments,
  setAdminCommentStatus,
  setCommentUserStatus,
  type ApiError,
  type ArticleComment,
} from "@/lib/api";

type CommentStatus = "pending" | "visible" | "hidden";

const statusOptions: Array<{ value: CommentStatus | "all"; label: string }> = [
  { value: "visible", label: "已公开" },
  { value: "hidden", label: "已隐藏" },
  { value: "pending", label: "待审核" },
  { value: "all", label: "全部" },
];

function shortTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 10);
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function statusLabel(status: CommentStatus) {
  if (status === "visible") return "已公开";
  if (status === "hidden") return "已隐藏";
  return "待审核";
}

export default function StudioComments({
  csrfToken,
  onNotice,
  onExpired,
}: {
  csrfToken: string;
  onNotice: (message: string) => void;
  onExpired: () => void;
}) {
  const [status, setStatus] = useState<CommentStatus | "all">("visible");
  const [comments, setComments] = useState<ArticleComment[]>([]);
  const [selectedId, setSelectedId] = useState("");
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

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const items = await listAdminComments(csrfToken, { status, limit: 200 });
      setComments(items);
      setSelectedId((current) =>
        items.some((item) => item.id === current) ? current : items[0]?.id || "",
      );
    } catch (reason) {
      handleFailure(reason, "评论列表暂时无法读取。");
    } finally {
      setLoading(false);
    }
  }, [csrfToken, handleFailure, status]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const selected = useMemo(
    () => comments.find((item) => item.id === selectedId) || null,
    [comments, selectedId],
  );

  const updateStatus = async (comment: ArticleComment, next: CommentStatus) => {
    setBusy(`status:${comment.id}`);
    try {
      await setAdminCommentStatus(csrfToken, comment.id, next);
      onNotice(next === "visible" ? "评论已公开。" : next === "hidden" ? "评论已隐藏。" : "评论已转为待审。");
      await refresh();
    } catch (reason) {
      handleFailure(reason, "无法更新评论状态。");
    } finally {
      setBusy("");
    }
  };

  const toggleBan = async (comment: ArticleComment) => {
    const next = comment.user.status === "banned" ? "active" : "banned";
    if (next === "banned" && !window.confirm(`封禁 @${comment.user.login} 的评论权限？`)) return;
    setBusy(`user:${comment.user.id}`);
    try {
      await setCommentUserStatus(csrfToken, comment.user.id, next);
      onNotice(next === "banned" ? `已封禁 @${comment.user.login}。` : `已解封 @${comment.user.login}。`);
      await refresh();
    } catch (reason) {
      handleFailure(reason, "无法更新用户状态。");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="studio-feature studio-comments-page">
      <section className="studio-feature-list" aria-label="评论列表">
        <header>
          <div>
            <span>Community</span>
            <strong>评论</strong>
          </div>
          <MessageSquare size={18} />
        </header>
        <div className="studio-comments-rail">
          <div className="studio-comments-filter" role="group" aria-label="评论状态">
            {statusOptions.map((option) => (
              <button
                type="button"
                key={option.value}
                className={status === option.value ? "active" : ""}
                onClick={() => setStatus(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
          <div className="studio-feature-list-body">
            {loading ? (
              <div className="studio-rail-state">
                <LoaderCircle size={18} className="spin" />
                正在读取评论
              </div>
            ) : comments.length === 0 ? (
              <div className="studio-rail-state">
                <CircleSlash size={18} />
                当前没有{status === "all" ? "" : statusLabel(status)}评论
              </div>
            ) : (
              comments.map((comment) => (
                <button
                  type="button"
                  key={comment.id}
                  className={selectedId === comment.id ? "active" : ""}
                  onClick={() => setSelectedId(comment.id)}
                >
                  <span className={`studio-comment-dot is-${comment.status}`} />
                  <span>
                    <strong>{comment.user.name || comment.user.login}</strong>
                    <small>@{comment.user.login} · {shortTime(comment.createdAt)}</small>
                    <small>{comment.postTitle || "未命名文章"}</small>
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      </section>

      <section className="studio-feature-editor" aria-label="评论详情">
        {!selected ? (
          <div className="studio-empty-copy">
            <MessageSquare size={24} />
            <h2>选择一条评论</h2>
            <p>待审核评论会优先显示在这里。</p>
          </div>
        ) : (
          <>
            <header className="studio-feature-editor-header">
              <div>
                <p>Comment · {statusLabel(selected.status)}</p>
                <h2>{selected.postTitle || "文章评论"}</h2>
              </div>
              <div>
                {selected.status !== "visible" && (
                  <button
                    type="button"
                    className="studio-primary-action"
                    disabled={Boolean(busy)}
                    onClick={() => void updateStatus(selected, "visible")}
                  >
                    {busy === `status:${selected.id}` ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />}
                    公开
                  </button>
                )}
                {selected.status !== "hidden" && (
                  <button
                    type="button"
                    className="studio-secondary-action"
                    disabled={Boolean(busy)}
                    onClick={() => void updateStatus(selected, "hidden")}
                  >
                    <EyeOff size={15} />
                    隐藏
                  </button>
                )}
                {selected.status !== "pending" && (
                  <button
                    type="button"
                    className="studio-text-button"
                    disabled={Boolean(busy)}
                    onClick={() => void updateStatus(selected, "pending")}
                  >
                    转待审
                  </button>
                )}
              </div>
            </header>

            <div className="studio-comment-detail">
              <aside className="studio-comment-author">
                {selected.user.avatarUrl ? (
                  <img src={selected.user.avatarUrl} alt="" />
                ) : (
                  <UserRound size={28} />
                )}
                <div>
                  <strong>{selected.user.name || selected.user.login}</strong>
                  <a href={`https://github.com/${selected.user.login}`} target="_blank" rel="noreferrer">
                    @{selected.user.login}
                  </a>
                  <span>{shortTime(selected.createdAt)}</span>
                </div>
                <button
                  type="button"
                  className={selected.user.status === "banned" ? "studio-secondary-action" : "studio-danger-action"}
                  disabled={Boolean(busy)}
                  onClick={() => void toggleBan(selected)}
                >
                  {selected.user.status === "banned" ? <ShieldCheck size={15} /> : <ShieldBan size={15} />}
                  {selected.user.status === "banned" ? "解除封禁" : "封禁用户"}
                </button>
              </aside>

              <article className="studio-comment-preview markdown-body">
                <div dangerouslySetInnerHTML={{ __html: selected.bodyHtml }} />
              </article>

              <footer className="studio-comment-links">
                <a
                  href={`https://sails.oxygenai.top/articles/${encodeURIComponent(selected.postSlug || "")}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Eye size={14} />
                  查看文章
                </a>
                <span>评论 ID · {selected.id.slice(-10)}</span>
              </footer>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
