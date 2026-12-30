export default function PostListSkeleton({
  rows = 4,
  roomy = false,
}: {
  rows?: number;
  roomy?: boolean;
}) {
  return (
    <div className="tech-skeleton-wrap" role="status" aria-live="polite">
      <span className="sr-only">正在加载文章…</span>
      <ul
        className={`tech-post-list tech-skeleton-list ${roomy ? "is-roomy" : ""}`}
        aria-hidden="true"
      >
        {Array.from({ length: rows }).map((_, index) => (
          <li key={index}>
            <span className="tech-post-row tech-skeleton-row">
              <span className="tech-skeleton-date" />
              <span className="tech-post-row-body">
                <span className="tech-skeleton-bar is-title" />
                <span className="tech-skeleton-bar is-desc" />
              </span>
              <span className="tech-skeleton-tags">
                <span className="tech-skeleton-bar is-tag" />
                <span className="tech-skeleton-bar is-tag" />
              </span>
              <span className="tech-post-row-minutes">
                <span className="tech-skeleton-bar is-min" />
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
