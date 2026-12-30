import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import type { CollectionSummary } from "@/lib/api";

export default function TechCollectionCard({
  collection,
  id,
}: {
  collection: CollectionSummary;
  id?: string;
}) {
  return (
    <Link
      id={id}
      to={`/collections/${encodeURIComponent(collection.slug)}`}
      className="tech-collection-card"
    >
      <div className="tech-collection-card-body">
        <span className="tech-collection-count">{collection.postCount} 篇</span>
        <strong>{collection.title}</strong>
        <p>{collection.description || "尚未写下合集简介。"}</p>
      </div>
      <span className="tech-text-link">
        查看合集
        <ArrowUpRight size={13} />
      </span>
    </Link>
  );
}
