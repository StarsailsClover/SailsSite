import {
  BookMarked,
  FileText,
  Images,
  Layers3,
  ListMusic,
  MessageSquare,
  Music2,
  Type,
} from "lucide-react";
import type { SiteChannel } from "@/lib/siteChannel";

export type StudioMode =
  | "posts"
  | "collections"
  | "music"
  | "playlists"
  | "media"
  | "copy"
  | "comments"
  | "wiki";

const modes = [
  { id: "posts" as const, label: "文章", icon: FileText },
  { id: "collections" as const, label: "合集", icon: Layers3 },
  { id: "music" as const, label: "音乐", icon: Music2 },
  { id: "playlists" as const, label: "歌单", icon: ListMusic },
  { id: "media" as const, label: "媒体", icon: Images },
  { id: "copy" as const, label: "文案", icon: Type },
  { id: "comments" as const, label: "评论", icon: MessageSquare },
  { id: "wiki" as const, label: "Wiki", icon: BookMarked },
];

export default function StudioModeBar({
  mode,
  onMode,
  channel = "personal",
}: {
  mode: StudioMode;
  onMode: (mode: StudioMode) => void;
  channel?: SiteChannel;
}) {
  const visibleModes =
    channel === "tech"
      ? modes.filter((item) => ["posts", "collections", "media", "comments", "wiki"].includes(item.id))
      : modes.filter((item) => !["comments", "wiki"].includes(item.id));
  const brand = channel === "tech"
    ? { name: "Sails's Tech.", label: "Editor" }
    : { name: "StarsailsClover", label: "Writing Room" };
  const publicUrl =
    channel === "tech" ? "https://sails.oxygenai.top" : "https://sails.primaai.top";
  return (
    <header className="studio-modebar">
      <a href={publicUrl} className="studio-modebar-brand">
        <span>{brand.name}</span>
        <strong>{brand.label}</strong>
      </a>
      <nav aria-label="管理功能区">
        {visibleModes.map((item) => {
          const Icon = item.icon;
          return (
            <button
              type="button"
              key={item.id}
              className={mode === item.id ? "active" : ""}
              onClick={() => onMode(item.id)}
              aria-label={item.label}
              title={item.label}
            >
              <Icon size={16} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
      <a className="studio-modebar-public" href={publicUrl}>
        查看主站
      </a>
    </header>
  );
}
