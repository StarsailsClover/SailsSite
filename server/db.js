import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
  excerptFromMarkdown,
  normalizePostInput,
  readingMinutes,
  renderMarkdown,
  slugify,
} from "./content.js";

function nowIso() {
  return new Date().toISOString();
}

function safeJson(value, fallback) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function rowToPost(row, { includeBody = true } = {}) {
  if (!row) return null;
  const post = {
    id: row.id,
    slug: row.slug,
    channel: row.channel || "personal",
    title: row.title,
    description: row.excerpt,
    coverUrl: row.cover_url || "",
    tags: safeJson(row.tags_json, []),
    status: row.status,
    featured: Boolean(row.featured),
    publishedAt: row.published_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    version: row.version,
    readingMinutes: row.reading_minutes,
  };
  if (includeBody) {
    post.bodyMarkdown = row.body_markdown;
    // Re-render on read so existing posts pick up Markdown pipeline upgrades
    // without requiring an article edit or a database migration.
    post.bodyHtml = renderMarkdown(row.body_markdown);
  }
  return post;
}

function rowToCollection(row) {
  if (!row) return null;
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    coverUrl: row.cover_url || "",
    channel: row.channel || "personal",
    status: row.status,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    version: row.version,
    postCount: Number(row.post_count ?? 0),
  };
}

function rowToMedia(row) {
  if (!row) return null;
  return {
    id: row.id,
    filename: row.filename,
    originalName: row.original_name,
    mimeType: row.mime_type,
    kind: row.kind,
    bytes: row.bytes,
    width: row.width,
    height: row.height,
    createdAt: row.created_at,
    url: `/uploads/${row.filename}`,
  };
}

function rowToAnnotationMessage(row) {
  if (!row) return null;
  return {
    id: row.id,
    threadId: row.thread_id,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    version: row.version,
    bodyMarkdown: row.body_markdown,
    bodyHtml: row.body_html,
    user: {
      id: row.user_id,
      login: row.login,
      name: row.user_name || row.login,
      avatarUrl: row.avatar_url,
    },
  };
}

function rowToAnnotationThread(row, messages = []) {
  if (!row) return null;
  return {
    id: row.id,
    postId: row.post_id,
    channel: row.channel || "tech",
    selectorHash: row.selector_hash,
    quote: row.quote,
    prefix: row.prefix,
    suffix: row.suffix,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    participantCount: Number(row.participant_count ?? 0),
    messageCount: Number(row.message_count ?? messages.length),
    messages,
  };
}

function rowToMusicAlbum(row) {
  if (!row) return null;
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    artistName: row.artist_name,
    artistBio: row.artist_bio,
    description: row.description,
    coverUrl: row.cover_url || "",
    genre: row.genre,
    releaseDate: row.release_date,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    version: row.version,
    trackCount: Number(row.track_count ?? 0),
  };
}

function rowToMusicTrack(row, { includeLyrics = true } = {}) {
  if (!row) return null;
  return {
    id: row.id,
    albumId: row.album_id,
    albumSlug: row.album_slug || "",
    albumTitle: row.album_title || "",
    title: row.title,
    artistName: row.artist_name,
    coverUrl: row.cover_url || "",
    genre: row.genre,
    audioUrl: row.audio_url || "",
    durationSeconds: Number(row.duration_seconds ?? 0),
    trackNumber: Number(row.track_number ?? 1),
    lyricsLrc: includeLyrics ? row.lyrics_lrc || "" : "",
    translationLrc: includeLyrics ? row.translation_lrc || "" : "",
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    version: row.version,
  };
}

function normalizeMusicText(value, field, maxLength, required = false) {
  const text = String(value ?? "").trim();
  if (required && !text) throw new ValidationError(`${field}不能为空`);
  if (text.length > maxLength) throw new ValidationError(`${field}过长`);
  return text;
}

function rowToMusicPlaylist(row) {
  if (!row) return null;
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    coverUrl: row.cover_url || "",
    sortOrder: Number(row.sort_order ?? 0),
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    version: row.version,
    trackCount: Number(row.track_count ?? 0),
  };
}

function rowToMusicPlaylistTrack(row, { includeLyrics = true } = {}) {
  if (!row) return null;
  return {
    id: row.id,
    playlistId: row.playlist_id,
    position: Number(row.position ?? 1),
    title: row.title,
    artistName: row.artist_name || "",
    albumTitle: row.album_title || "",
    coverUrl: row.cover_url || "",
    audioUrl: row.audio_url || "",
    source: row.source || "external",
    externalId: row.external_id || "",
    genre: row.genre || "",
    durationSeconds: Number(row.duration_seconds ?? 0),
    lyricsLrc: includeLyrics ? row.lyrics_lrc || "" : "",
    translationLrc: includeLyrics ? row.translation_lrc || "" : "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    version: row.version,
  };
}

function normalizePlaylistAudioUrl(value, field) {
  const url = String(value ?? "").trim();
  if (!url) return "";
  if (url.length > 1200) throw new ValidationError(`${field}过长`);
  if (url.startsWith("/") && !url.startsWith("//")) return url;
  if (/^https?:\/\//i.test(url)) return url;
  throw new ValidationError(`${field}必须是站内上传或 http(s) 地址`);
}

function normalizePlaylistSource(value) {
  const source = String(value ?? "").trim().toLowerCase();
  if (["local", "netease", "external"].includes(source)) return source;
  return "external";
}

function normalizeMusicUrl(value, field) {
  const url = String(value ?? "").trim();
  if (!url) return "";
  if (url.length > 1000) throw new ValidationError(`${field}过长`);
  if (
    !url.startsWith("/uploads/") &&
    !url.startsWith("/assets/") &&
    !/^https:\/\//i.test(url)
  ) {
    throw new ValidationError(`${field}必须是站内上传或 HTTPS 地址`);
  }
  return url;
}

function normalizeMusicReleaseDate(value) {
  const date = String(value ?? "").trim();
  if (!date) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new ValidationError("发行日期格式无效");
  }
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date
  ) {
    throw new ValidationError("发行日期格式无效");
  }
  return date;
}

function normalizeLrc(value) {
  const text = String(value ?? "").replace(/\r\n?/g, "\n").trim();
  if (text.length > 120_000) throw new ValidationError("歌词内容过长");
  return text;
}

function escapeLike(value) {
  return String(value).replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_");
}

function mergeMissingDefaults(defaultValue, storedValue) {
  if (
    !defaultValue ||
    typeof defaultValue !== "object" ||
    Array.isArray(defaultValue) ||
    !storedValue ||
    typeof storedValue !== "object" ||
    Array.isArray(storedValue)
  ) {
    return storedValue === undefined ? defaultValue : storedValue;
  }
  const merged = { ...storedValue };
  for (const [key, value] of Object.entries(defaultValue)) {
    merged[key] = mergeMissingDefaults(value, merged[key]);
  }
  return merged;
}

function revisionSnapshot(post) {
  return JSON.stringify({
    title: post.title,
    slug: post.slug,
    description: post.description,
    bodyMarkdown: post.bodyMarkdown,
    bodyHtml: post.bodyHtml,
    coverUrl: post.coverUrl,
    tags: post.tags,
    status: post.status,
    featured: post.featured,
    publishedAt: post.publishedAt,
  });
}

export class SiteDatabase {
  constructor(filename) {
    mkdirSync(path.dirname(filename), { recursive: true });
    this.db = new DatabaseSync(filename);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;

      CREATE TABLE IF NOT EXISTS posts (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        channel TEXT NOT NULL DEFAULT 'personal',
        title TEXT NOT NULL,
        excerpt TEXT NOT NULL DEFAULT '',
        body_markdown TEXT NOT NULL DEFAULT '',
        body_html TEXT NOT NULL DEFAULT '',
        cover_url TEXT,
        tags_json TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'draft',
        featured INTEGER NOT NULL DEFAULT 0,
        published_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        reading_minutes INTEGER NOT NULL DEFAULT 1,
        deleted_at TEXT
      );

      CREATE TABLE IF NOT EXISTS post_revisions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        post_id TEXT NOT NULL,
        version INTEGER NOT NULL,
        snapshot_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        created_by TEXT NOT NULL,
        FOREIGN KEY(post_id) REFERENCES posts(id)
      );

      CREATE TABLE IF NOT EXISTS admin_sessions (
        token_hash TEXT PRIMARY KEY,
        username TEXT NOT NULL,
        csrf_token TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        last_seen INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS auth_attempts (
        ip_hash TEXT NOT NULL,
        username TEXT NOT NULL,
        failures INTEGER NOT NULL DEFAULT 0,
        window_start INTEGER NOT NULL,
        blocked_until INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY(ip_hash, username)
      );

      CREATE TABLE IF NOT EXISTS admin_audit (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event TEXT NOT NULL,
        username TEXT,
        ip_hash TEXT,
        user_agent TEXT,
        metadata_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS collections (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        channel TEXT NOT NULL DEFAULT 'personal',
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        cover_url TEXT,
        status TEXT NOT NULL DEFAULT 'draft',
        sort_order TEXT NOT NULL DEFAULT 'newest',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        deleted_at TEXT
      );

      CREATE TABLE IF NOT EXISTS collection_posts (
        collection_id TEXT NOT NULL,
        post_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY(collection_id, post_id),
        FOREIGN KEY(collection_id) REFERENCES collections(id),
        FOREIGN KEY(post_id) REFERENCES posts(id)
      );

      CREATE TABLE IF NOT EXISTS site_settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS media (
        id TEXT PRIMARY KEY,
        filename TEXT NOT NULL UNIQUE,
        original_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        kind TEXT NOT NULL,
        bytes INTEGER NOT NULL,
        width INTEGER,
        height INTEGER,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS cache_entries (
        cache_key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        fetched_at TEXT NOT NULL,
        expires_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS music_albums (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        artist_name TEXT NOT NULL,
        artist_bio TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        cover_url TEXT,
        genre TEXT NOT NULL DEFAULT '',
        release_date TEXT,
        status TEXT NOT NULL DEFAULT 'draft',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        deleted_at TEXT
      );

      CREATE TABLE IF NOT EXISTS music_tracks (
        id TEXT PRIMARY KEY,
        album_id TEXT NOT NULL,
        title TEXT NOT NULL,
        artist_name TEXT NOT NULL,
        cover_url TEXT,
        genre TEXT NOT NULL DEFAULT '',
        audio_url TEXT NOT NULL DEFAULT '',
        duration_seconds INTEGER NOT NULL DEFAULT 0,
        track_number INTEGER NOT NULL DEFAULT 1,
        lyrics_lrc TEXT NOT NULL DEFAULT '',
        translation_lrc TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'draft',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        deleted_at TEXT,
        FOREIGN KEY(album_id) REFERENCES music_albums(id)
      );

      CREATE TABLE IF NOT EXISTS music_playlists (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        cover_url TEXT,
        sort_order INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'draft',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        deleted_at TEXT
      );

      CREATE TABLE IF NOT EXISTS music_playlist_tracks (
        id TEXT PRIMARY KEY,
        playlist_id TEXT NOT NULL,
        position INTEGER NOT NULL DEFAULT 1,
        title TEXT NOT NULL,
        artist_name TEXT NOT NULL DEFAULT '',
        album_title TEXT NOT NULL DEFAULT '',
        cover_url TEXT,
        audio_url TEXT NOT NULL DEFAULT '',
        source TEXT NOT NULL DEFAULT 'external',
        external_id TEXT NOT NULL DEFAULT '',
        genre TEXT NOT NULL DEFAULT '',
        duration_seconds INTEGER NOT NULL DEFAULT 0,
        lyrics_lrc TEXT NOT NULL DEFAULT '',
        translation_lrc TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        deleted_at TEXT,
        FOREIGN KEY(playlist_id) REFERENCES music_playlists(id)
      );

      CREATE TABLE IF NOT EXISTS wiki_terms (
        term TEXT PRIMARY KEY,
        page_title TEXT NOT NULL,
        page_id INTEGER,
        status TEXT NOT NULL DEFAULT 'enabled',
        priority INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS wiki_term_blocklist (
        term TEXT PRIMARY KEY,
        reason TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS post_wiki_terms (
        post_id TEXT NOT NULL,
        term TEXT NOT NULL,
        page_title TEXT NOT NULL,
        page_id INTEGER,
        position INTEGER NOT NULL DEFAULT 0,
        priority INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY(post_id, term),
        FOREIGN KEY(post_id) REFERENCES posts(id)
      );

      CREATE TABLE IF NOT EXISTS post_wiki_scans (
        post_id TEXT PRIMARY KEY,
        source_hash TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'ready',
        scanned_at TEXT NOT NULL,
        error TEXT NOT NULL DEFAULT '',
        FOREIGN KEY(post_id) REFERENCES posts(id)
      );

      CREATE TABLE IF NOT EXISTS wiki_entries (
        page_title TEXT PRIMARY KEY,
        display_title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        extract TEXT NOT NULL DEFAULT '',
        thumbnail_url TEXT NOT NULL DEFAULT '',
        source_url TEXT NOT NULL DEFAULT '',
        license_name TEXT NOT NULL DEFAULT '',
        license_url TEXT NOT NULL DEFAULT '',
        fetched_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS comment_users (
        id TEXT PRIMARY KEY,
        github_id INTEGER NOT NULL UNIQUE,
        login TEXT NOT NULL,
        name TEXT NOT NULL DEFAULT '',
        avatar_url TEXT NOT NULL DEFAULT '',
        github_created_at TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS comments (
        id TEXT PRIMARY KEY,
        post_id TEXT NOT NULL,
        channel TEXT NOT NULL DEFAULT 'tech',
        parent_id TEXT,
        user_id TEXT NOT NULL,
        body_markdown TEXT NOT NULL,
        body_html TEXT NOT NULL,
        annotation_thread_id TEXT,
        annotation_quote TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        deleted_at TEXT,
        FOREIGN KEY(post_id) REFERENCES posts(id),
        FOREIGN KEY(user_id) REFERENCES comment_users(id)
      );

      CREATE TABLE IF NOT EXISTS comment_sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        last_seen INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS annotation_threads (
        id TEXT PRIMARY KEY,
        post_id TEXT NOT NULL,
        channel TEXT NOT NULL DEFAULT 'tech',
        selector_hash TEXT NOT NULL,
        quote TEXT NOT NULL,
        prefix TEXT NOT NULL DEFAULT '',
        suffix TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'visible',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(post_id, selector_hash),
        FOREIGN KEY(post_id) REFERENCES posts(id)
      );

      CREATE TABLE IF NOT EXISTS annotation_messages (
        id TEXT PRIMARY KEY,
        thread_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        body_markdown TEXT NOT NULL,
        body_html TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'visible',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        deleted_at TEXT,
        FOREIGN KEY(thread_id) REFERENCES annotation_threads(id),
        FOREIGN KEY(user_id) REFERENCES comment_users(id)
      );

      CREATE TABLE IF NOT EXISTS oauth_states (
        state TEXT PRIMARY KEY,
        code_verifier TEXT NOT NULL,
        return_to TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS post_translations (
        post_id TEXT NOT NULL,
        lang TEXT NOT NULL,
        source_hash TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        body_markdown TEXT NOT NULL,
        model TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'ready',
        translated_at TEXT NOT NULL,
        PRIMARY KEY(post_id, lang)
      );

      CREATE INDEX IF NOT EXISTS idx_posts_public ON posts(status, published_at, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_posts_updated ON posts(updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_revisions_post ON post_revisions(post_id, version DESC);
      CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON admin_sessions(expires_at);
      CREATE INDEX IF NOT EXISTS idx_collections_public ON collections(status, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_collection_posts ON collection_posts(collection_id, post_id);
      CREATE INDEX IF NOT EXISTS idx_media_created ON media(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_cache_expiry ON cache_entries(expires_at);
      CREATE INDEX IF NOT EXISTS idx_music_albums_public
        ON music_albums(status, release_date DESC, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_music_tracks_album
        ON music_tracks(album_id, status, track_number, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_music_playlists_public
        ON music_playlists(status, sort_order, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_music_playlist_tracks
        ON music_playlist_tracks(playlist_id, position, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_comments_post
        ON comments(post_id, status, created_at);
      CREATE INDEX IF NOT EXISTS idx_comment_sessions_expiry
        ON comment_sessions(expires_at);
      CREATE INDEX IF NOT EXISTS idx_annotation_threads_post
        ON annotation_threads(post_id, status, created_at);
      CREATE INDEX IF NOT EXISTS idx_annotation_messages_thread
        ON annotation_messages(thread_id, status, created_at);
      CREATE INDEX IF NOT EXISTS idx_oauth_states_expiry
        ON oauth_states(expires_at);
      CREATE INDEX IF NOT EXISTS idx_post_translations_lang
        ON post_translations(lang, translated_at);
      CREATE INDEX IF NOT EXISTS idx_post_wiki_terms_order
        ON post_wiki_terms(post_id, position);
      CREATE INDEX IF NOT EXISTS idx_wiki_entries_expiry
        ON wiki_entries(expires_at);
    `);

    // 旧库补列：channel 区分 primaai 个人站与 oxygenai 技术博客。
    for (const [table, column, ddl] of [
      ["posts", "channel", "ALTER TABLE posts ADD COLUMN channel TEXT NOT NULL DEFAULT 'personal'"],
      [
        "collections",
        "channel",
        "ALTER TABLE collections ADD COLUMN channel TEXT NOT NULL DEFAULT 'personal'",
      ],
      [
        "comments",
        "annotation_thread_id",
        "ALTER TABLE comments ADD COLUMN annotation_thread_id TEXT",
      ],
      [
        "comments",
        "annotation_quote",
        "ALTER TABLE comments ADD COLUMN annotation_quote TEXT NOT NULL DEFAULT ''",
      ],
    ]) {
      const columns = this.db.prepare(`PRAGMA table_info(${table})`).all();
      if (!columns.some((item) => item.name === column)) {
        this.db.exec(ddl);
      }
    }
    // 频道索引必须在补列之后创建，否则旧库会因缺列直接失败。
    this.db.exec(
      "CREATE INDEX IF NOT EXISTS idx_posts_channel_public ON posts(channel, status, published_at, deleted_at)",
    );
  }

  close() {
    this.db.close();
  }

  health() {
    return this.db.prepare("SELECT 1 AS ok").get()?.ok === 1;
  }

  seedIfEmpty(posts) {
    const count = this.db.prepare("SELECT COUNT(*) AS count FROM posts").get().count;
    if (count > 0) return false;
    for (const post of posts) {
      this.createPost(
        {
          ...post,
          description: post.description,
          bodyMarkdown: post.body,
          status: "published",
          publishedAt: post.publishedAt,
        },
        "seed",
      );
    }
    return true;
  }

  ensureSiteText(defaultText) {
    const existing = this.db
      .prepare("SELECT value_json FROM site_settings WHERE key = 'site_text'")
      .get();
    if (!existing) {
      this.db
        .prepare("INSERT INTO site_settings (key, value_json, updated_at) VALUES (?, ?, ?)")
        .run("site_text", JSON.stringify(defaultText), nowIso());
      return;
    }
    const stored = safeJson(existing.value_json, {});
    const merged = mergeMissingDefaults(defaultText, stored);
    if (JSON.stringify(merged) !== JSON.stringify(stored)) {
      this.db
        .prepare("UPDATE site_settings SET value_json = ?, updated_at = ? WHERE key = 'site_text'")
        .run(JSON.stringify(merged), nowIso());
    }
  }

  getSiteText(defaultText) {
    const row = this.db
      .prepare("SELECT value_json FROM site_settings WHERE key = 'site_text'")
      .get();
    return row ? safeJson(row.value_json, defaultText) : defaultText;
  }

  setSiteText(value, username = "admin") {
    const timestamp = nowIso();
    this.db
      .prepare(
        `INSERT INTO site_settings (key, value_json, updated_at)
         VALUES ('site_text', ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      )
      .run(JSON.stringify(value), timestamp);
    this.audit("site_text.update", username, {});
    return value;
  }

  getCache(cacheKey, { allowExpired = false } = {}) {
    const row = this.db
      .prepare("SELECT value_json, fetched_at, expires_at FROM cache_entries WHERE cache_key = ?")
      .get(cacheKey);
    if (!row) return null;
    if (!allowExpired && row.expires_at <= Date.now()) return null;
    return {
      value: safeJson(row.value_json, null),
      fetchedAt: row.fetched_at,
      expiresAt: row.expires_at,
    };
  }

  setCache(cacheKey, value, ttlMs) {
    const fetchedAt = nowIso();
    const expiresAt = Date.now() + ttlMs;
    this.db
      .prepare(
        `INSERT INTO cache_entries (cache_key, value_json, fetched_at, expires_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(cache_key) DO UPDATE SET
           value_json = excluded.value_json,
           fetched_at = excluded.fetched_at,
           expires_at = excluded.expires_at`,
      )
      .run(cacheKey, JSON.stringify(value), fetchedAt, expiresAt);
    return { value, fetchedAt, expiresAt };
  }

  listPublicCollections(channel = "personal") {
    return this.db
      .prepare(
        `SELECT c.*, COUNT(p.id) AS post_count
         FROM collections c
         LEFT JOIN collection_posts cp ON cp.collection_id = c.id
         LEFT JOIN posts p ON p.id = cp.post_id AND p.deleted_at IS NULL AND p.status = 'published'
         WHERE c.status = 'published' AND c.deleted_at IS NULL AND c.channel = ?
         GROUP BY c.id
         ORDER BY c.created_at DESC`,
      )
      .all(channel)
      .map(rowToCollection);
  }

  getPublicCollectionBySlug(slug, channel = "personal") {
    const row = this.db
      .prepare(
        `SELECT c.*, COUNT(p.id) AS post_count
         FROM collections c
         LEFT JOIN collection_posts cp ON cp.collection_id = c.id
         LEFT JOIN posts p
           ON p.id = cp.post_id
          AND p.deleted_at IS NULL
          AND p.status = 'published'
          AND p.published_at <= ?
         WHERE c.slug = ? AND c.status = 'published' AND c.deleted_at IS NULL
           AND c.channel = ?
         GROUP BY c.id`,
      )
      .get(nowIso(), slug, channel);
    return rowToCollection(row);
  }

  listPublishedCollectionsForPost(postId, channel = "personal") {
    return this.db
      .prepare(
        `SELECT c.*, COUNT(all_posts.id) AS post_count
         FROM collection_posts current
         JOIN collections c ON c.id = current.collection_id
         LEFT JOIN collection_posts cp ON cp.collection_id = c.id
         LEFT JOIN posts all_posts
           ON all_posts.id = cp.post_id
          AND all_posts.deleted_at IS NULL
          AND all_posts.status = 'published'
          AND all_posts.published_at <= ?
         WHERE current.post_id = ?
           AND c.channel = ?
           AND c.status = 'published'
           AND c.deleted_at IS NULL
         GROUP BY c.id
         ORDER BY c.created_at DESC`,
      )
      .all(nowIso(), postId, channel)
      .map(rowToCollection);
  }

  listCollectionPosts(collectionId, { includeDrafts = false } = {}) {
    this.markDuePosts();
    const conditions = [
      "cp.collection_id = ?",
      "p.deleted_at IS NULL",
    ];
    const params = [collectionId];
    if (!includeDrafts) {
      conditions.push("p.status = 'published'", "p.published_at <= ?");
      params.push(nowIso());
    }
    const collection = this.db
      .prepare("SELECT sort_order FROM collections WHERE id = ?")
      .get(collectionId);
    const direction = collection?.sort_order === "oldest" ? "ASC" : "DESC";
    return this.db
      .prepare(
        `SELECT p.* FROM posts p
         JOIN collection_posts cp ON cp.post_id = p.id
         WHERE ${conditions.join(" AND ")}
         ORDER BY p.published_at ${direction}, p.updated_at ${direction}`,
      )
      .all(...params)
      .map((row) => rowToPost(row, { includeBody: false }));
  }

  listAdminCollections(channel = "personal") {
    return this.db
      .prepare(
        `SELECT c.*, COUNT(p.id) AS post_count
         FROM collections c
         LEFT JOIN collection_posts cp ON cp.collection_id = c.id
         LEFT JOIN posts p ON p.id = cp.post_id AND p.deleted_at IS NULL
         WHERE c.deleted_at IS NULL AND c.channel = ?
         GROUP BY c.id
         ORDER BY c.updated_at DESC`,
      )
      .all(channel)
      .map(rowToCollection);
  }

  getAdminCollection(id, channel = null) {
    const row = this.db
      .prepare(
        `SELECT c.*, COUNT(p.id) AS post_count
         FROM collections c
         LEFT JOIN collection_posts cp ON cp.collection_id = c.id
         LEFT JOIN posts p ON p.id = cp.post_id AND p.deleted_at IS NULL
         WHERE c.id = ? AND c.deleted_at IS NULL
           AND (? IS NULL OR c.channel = ?)
         GROUP BY c.id`,
      )
      .get(id, channel, channel);
    return rowToCollection(row);
  }

  createCollection(input, username = "admin", channel = "personal") {
    const title = String(input.title || "").trim();
    if (!title) throw new ValidationError("合集标题不能为空");
    const slug = slugify(input.slug || title);
    const status = input.status === "published" ? "published" : "draft";
    const sortOrder = input.sortOrder === "oldest" ? "oldest" : "newest";
    const id = `collection_${randomUUID()}`;
    const timestamp = nowIso();
    try {
      this.db
        .prepare(
          `INSERT INTO collections (
            id, slug, channel, title, description, cover_url, status, sort_order,
            created_at, updated_at, version
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        )
        .run(
          id,
          slug,
          channel,
          title,
          String(input.description || "").slice(0, 1000),
          String(input.coverUrl || ""),
          status,
          sortOrder,
          timestamp,
          timestamp,
        );
    } catch (error) {
      if (String(error.message).includes("UNIQUE")) {
        throw new ConflictError("这个合集地址已被使用");
      }
      throw error;
    }
    this.audit("collection.create", username, { collectionId: id, slug });
    return this.getAdminCollection(id);
  }

  updateCollection(id, input, expectedVersion, username = "admin") {
    const current = this.getAdminCollection(id);
    if (!current) throw new NotFoundError("合集不存在");
    if (Number(expectedVersion) !== current.version) throw new ConflictError();
    const title =
      input.title !== undefined ? String(input.title).trim() : current.title;
    if (!title) throw new ValidationError("合集标题不能为空");
    const slug =
      input.slug !== undefined ? slugify(input.slug) : current.slug;
    const description =
      input.description !== undefined
        ? String(input.description).slice(0, 1000)
        : current.description;
    const coverUrl =
      input.coverUrl !== undefined ? String(input.coverUrl) : current.coverUrl;
    const status =
      input.status !== undefined
        ? input.status === "published"
          ? "published"
          : "draft"
        : current.status;
    const sortOrder =
      input.sortOrder !== undefined
        ? input.sortOrder === "oldest"
          ? "oldest"
          : "newest"
        : current.sortOrder;
    try {
      const result = this.db
        .prepare(
          `UPDATE collections SET
            slug = ?, title = ?, description = ?, cover_url = ?, status = ?,
            sort_order = ?, updated_at = ?, version = version + 1
           WHERE id = ? AND version = ? AND deleted_at IS NULL`,
        )
        .run(
          slug,
          title,
          description,
          coverUrl,
          status,
          sortOrder,
          nowIso(),
          id,
          current.version,
        );
      if (result.changes !== 1) throw new ConflictError();
    } catch (error) {
      if (String(error.message).includes("UNIQUE")) {
        throw new ConflictError("这个合集地址已被使用");
      }
      throw error;
    }
    this.audit("collection.update", username, { collectionId: id });
    return this.getAdminCollection(id);
  }

  updateCollectionWithPosts(
    id,
    input,
    postIds,
    expectedVersion,
    username = "admin",
  ) {
    const current = this.getAdminCollection(id);
    if (!current) throw new NotFoundError("合集不存在");
    if (Number(expectedVersion) !== current.version) throw new ConflictError();
    const title =
      input.title !== undefined ? String(input.title).trim() : current.title;
    if (!title) throw new ValidationError("合集标题不能为空");
    const slug =
      input.slug !== undefined ? slugify(input.slug) : current.slug;
    const description =
      input.description !== undefined
        ? String(input.description).slice(0, 1000)
        : current.description;
    const coverUrl =
      input.coverUrl !== undefined ? String(input.coverUrl) : current.coverUrl;
    const status =
      input.status !== undefined
        ? input.status === "published"
          ? "published"
          : "draft"
        : current.status;
    const sortOrder =
      input.sortOrder !== undefined
        ? input.sortOrder === "oldest"
          ? "oldest"
          : "newest"
        : current.sortOrder;
    const ids = Array.from(
      new Set((Array.isArray(postIds) ? postIds : []).map(String)),
    ).slice(0, 200);
    for (const postId of ids) {
      if (!this.getAdminById(postId)) {
        throw new ValidationError("文章列表中包含不存在的文章");
      }
    }
    const timestamp = nowIso();
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = this.db
        .prepare(
          `UPDATE collections SET
            slug = ?, title = ?, description = ?, cover_url = ?, status = ?,
            sort_order = ?, updated_at = ?, version = version + 1
           WHERE id = ? AND version = ? AND deleted_at IS NULL`,
        )
        .run(
          slug,
          title,
          description,
          coverUrl,
          status,
          sortOrder,
          timestamp,
          id,
          current.version,
        );
      if (result.changes !== 1) throw new ConflictError();
      this.db
        .prepare("DELETE FROM collection_posts WHERE collection_id = ?")
        .run(id);
      const insert = this.db.prepare(
        "INSERT INTO collection_posts (collection_id, post_id, created_at) VALUES (?, ?, ?)",
      );
      for (const postId of ids) insert.run(id, postId, timestamp);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      if (String(error.message).includes("UNIQUE")) {
        throw new ConflictError("这个合集地址已被使用");
      }
      throw error;
    }
    this.audit("collection.update_with_posts", username, {
      collectionId: id,
      count: ids.length,
    });
    return this.getAdminCollection(id);
  }

  setCollectionPosts(id, postIds, username = "admin", expectedVersion) {
    const collection = this.getAdminCollection(id);
    if (!collection) throw new NotFoundError("合集不存在");
    if (
      expectedVersion !== undefined &&
      Number(expectedVersion) !== collection.version
    ) {
      throw new ConflictError();
    }
    const ids = Array.from(
      new Set((Array.isArray(postIds) ? postIds : []).map(String)),
    ).slice(0, 200);
    for (const postId of ids) {
      if (!this.getAdminById(postId)) {
        throw new ValidationError("文章列表中包含不存在的文章");
      }
    }
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db
        .prepare("DELETE FROM collection_posts WHERE collection_id = ?")
        .run(id);
      const insert = this.db.prepare(
        "INSERT INTO collection_posts (collection_id, post_id, created_at) VALUES (?, ?, ?)",
      );
      const timestamp = nowIso();
      for (const postId of ids) insert.run(id, postId, timestamp);
      this.db
        .prepare(
          "UPDATE collections SET updated_at = ?, version = version + 1 WHERE id = ?",
        )
        .run(timestamp, id);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    this.audit("collection.posts.update", username, {
      collectionId: id,
      count: ids.length,
    });
    return this.getAdminCollection(id);
  }

  deleteCollection(id, expectedVersion, username = "admin") {
    const current = this.getAdminCollection(id);
    if (!current) throw new NotFoundError("合集不存在");
    if (Number(expectedVersion) !== current.version) throw new ConflictError();
    const timestamp = nowIso();
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db
        .prepare(
          "UPDATE collections SET deleted_at = ?, updated_at = ?, version = version + 1 WHERE id = ? AND version = ?",
        )
        .run(timestamp, timestamp, id, current.version);
      this.db
        .prepare("DELETE FROM collection_posts WHERE collection_id = ?")
        .run(id);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    this.audit("collection.delete", username, { collectionId: id });
  }

  listPublicMusicAlbums() {
    return this.db
      .prepare(
        `SELECT a.*, COUNT(t.id) AS track_count
         FROM music_albums a
         LEFT JOIN music_tracks t
           ON t.album_id = a.id
          AND t.status = 'published'
          AND t.deleted_at IS NULL
         WHERE a.status = 'published' AND a.deleted_at IS NULL
         GROUP BY a.id
         ORDER BY COALESCE(a.release_date, substr(a.created_at, 1, 10)) DESC,
                  a.created_at DESC`,
      )
      .all()
      .map(rowToMusicAlbum);
  }

  listAdminMusicAlbums() {
    return this.db
      .prepare(
        `SELECT a.*, COUNT(t.id) AS track_count
         FROM music_albums a
         LEFT JOIN music_tracks t
           ON t.album_id = a.id
          AND t.deleted_at IS NULL
         WHERE a.deleted_at IS NULL
         GROUP BY a.id
         ORDER BY a.updated_at DESC`,
      )
      .all()
      .map(rowToMusicAlbum);
  }

  getAdminMusicAlbum(id) {
    const row = this.db
      .prepare(
        `SELECT a.*, COUNT(t.id) AS track_count
         FROM music_albums a
         LEFT JOIN music_tracks t
           ON t.album_id = a.id
          AND t.deleted_at IS NULL
         WHERE a.id = ? AND a.deleted_at IS NULL
         GROUP BY a.id`,
      )
      .get(id);
    const album = rowToMusicAlbum(row);
    if (!album) return null;
    album.tracks = this.db
      .prepare(
        `SELECT t.*, a.slug AS album_slug, a.title AS album_title
         FROM music_tracks t
         JOIN music_albums a ON a.id = t.album_id
         WHERE t.album_id = ? AND t.deleted_at IS NULL
         ORDER BY t.track_number ASC, t.created_at ASC`,
      )
      .all(id)
      .map(rowToMusicTrack);
    return album;
  }

  getPublicMusicAlbumBySlug(slug) {
    const row = this.db
      .prepare(
        `SELECT a.*, COUNT(t.id) AS track_count
         FROM music_albums a
         LEFT JOIN music_tracks t
           ON t.album_id = a.id
          AND t.status = 'published'
          AND t.deleted_at IS NULL
         WHERE a.slug = ? AND a.status = 'published' AND a.deleted_at IS NULL
         GROUP BY a.id`,
      )
      .get(slug);
    const album = rowToMusicAlbum(row);
    if (!album) return null;
    album.tracks = this.db
      .prepare(
        `SELECT t.*, a.slug AS album_slug, a.title AS album_title
         FROM music_tracks t
         JOIN music_albums a ON a.id = t.album_id
         WHERE t.album_id = ?
           AND t.status = 'published'
           AND t.deleted_at IS NULL
         ORDER BY t.track_number ASC, t.created_at ASC`,
      )
      .all(album.id)
      .map(rowToMusicTrack);
    return album;
  }

  listPublicMusicTracks(limit = 300) {
    const safeLimit = Math.min(1000, Math.max(1, Number(limit) || 300));
    return this.db
      .prepare(
        `SELECT t.*, a.slug AS album_slug, a.title AS album_title
         FROM music_tracks t
         JOIN music_albums a ON a.id = t.album_id
         WHERE t.status = 'published'
           AND t.deleted_at IS NULL
           AND a.status = 'published'
           AND a.deleted_at IS NULL
         ORDER BY COALESCE(a.release_date, substr(a.created_at, 1, 10)) DESC,
                  t.track_number ASC,
                  t.created_at ASC
         LIMIT ?`,
      )
      .all(safeLimit)
      .map((row) => rowToMusicTrack(row, { includeLyrics: false }));
  }

  createMusicAlbum(input, username = "admin") {
    const title = normalizeMusicText(input.title, "专辑名称", 160, true);
    const slug = slugify(input.slug || title);
    const artistName = normalizeMusicText(
      input.artistName || "StarsailsClover",
      "歌手名称",
      120,
      true,
    );
    const artistBio = normalizeMusicText(input.artistBio, "歌手简介", 3000);
    const description = normalizeMusicText(input.description, "专辑简介", 5000);
    const coverUrl = normalizeMusicUrl(input.coverUrl, "封面地址");
    const genre = normalizeMusicText(input.genre || "未分类", "流派", 80);
    const releaseDate =
      normalizeMusicReleaseDate(input.releaseDate) ||
      new Date().toISOString().slice(0, 10);
    const status = input.status === "published" ? "published" : "draft";
    const id = `album_${randomUUID()}`;
    const timestamp = nowIso();
    try {
      this.db
        .prepare(
          `INSERT INTO music_albums (
            id, slug, title, artist_name, artist_bio, description, cover_url,
            genre, release_date, status, created_at, updated_at, version
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        )
        .run(
          id,
          slug,
          title,
          artistName,
          artistBio,
          description,
          coverUrl,
          genre,
          releaseDate,
          status,
          timestamp,
          timestamp,
        );
    } catch (error) {
      if (String(error.message).includes("UNIQUE")) {
        throw new ConflictError("这个专辑地址已被使用");
      }
      throw error;
    }
    this.audit("music.album.create", username, { albumId: id, slug });
    return this.getAdminMusicAlbum(id);
  }

  updateMusicAlbum(id, input, expectedVersion, username = "admin") {
    const current = this.getAdminMusicAlbum(id);
    if (!current) throw new NotFoundError("专辑不存在");
    if (Number(expectedVersion) !== current.version) throw new ConflictError();

    const title =
      input.title !== undefined
        ? normalizeMusicText(input.title, "专辑名称", 160, true)
        : current.title;
    const slug =
      input.slug !== undefined ? slugify(input.slug || title) : current.slug;
    const artistName =
      input.artistName !== undefined
        ? normalizeMusicText(input.artistName, "歌手名称", 120, true)
        : current.artistName;
    const artistBio =
      input.artistBio !== undefined
        ? normalizeMusicText(input.artistBio, "歌手简介", 3000)
        : current.artistBio;
    const description =
      input.description !== undefined
        ? normalizeMusicText(input.description, "专辑简介", 5000)
        : current.description;
    const coverUrl =
      input.coverUrl !== undefined
        ? normalizeMusicUrl(input.coverUrl, "封面地址")
        : current.coverUrl;
    const genre =
      input.genre !== undefined
        ? normalizeMusicText(input.genre || "未分类", "流派", 80)
        : current.genre;
    const releaseDate =
      input.releaseDate !== undefined
        ? normalizeMusicReleaseDate(input.releaseDate)
        : current.releaseDate;
    const status =
      input.status !== undefined
        ? input.status === "published"
          ? "published"
          : "draft"
        : current.status;

    try {
      const result = this.db
        .prepare(
          `UPDATE music_albums SET
            slug = ?, title = ?, artist_name = ?, artist_bio = ?,
            description = ?, cover_url = ?, genre = ?, release_date = ?,
            status = ?, updated_at = ?, version = version + 1
           WHERE id = ? AND version = ? AND deleted_at IS NULL`,
        )
        .run(
          slug,
          title,
          artistName,
          artistBio,
          description,
          coverUrl,
          genre,
          releaseDate,
          status,
          nowIso(),
          id,
          current.version,
        );
      if (result.changes !== 1) throw new ConflictError();
    } catch (error) {
      if (String(error.message).includes("UNIQUE")) {
        throw new ConflictError("这个专辑地址已被使用");
      }
      throw error;
    }
    this.audit("music.album.update", username, {
      albumId: id,
      version: current.version + 1,
    });
    return this.getAdminMusicAlbum(id);
  }

  deleteMusicAlbum(id, expectedVersion, username = "admin") {
    const current = this.getAdminMusicAlbum(id);
    if (!current) throw new NotFoundError("专辑不存在");
    if (Number(expectedVersion) !== current.version) throw new ConflictError();
    const timestamp = nowIso();
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db
        .prepare(
          `UPDATE music_albums
           SET deleted_at = ?, updated_at = ?, version = version + 1
           WHERE id = ? AND version = ?`,
        )
        .run(timestamp, timestamp, id, current.version);
      this.db
        .prepare(
          `UPDATE music_tracks
           SET deleted_at = ?, updated_at = ?, version = version + 1
           WHERE album_id = ? AND deleted_at IS NULL`,
        )
        .run(timestamp, timestamp, id);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    this.audit("music.album.delete", username, { albumId: id });
  }

  createMusicTrack(albumId, input, username = "admin") {
    const album = this.getAdminMusicAlbum(albumId);
    if (!album) throw new NotFoundError("专辑不存在");
    const title = normalizeMusicText(input.title, "单曲名称", 180, true);
    const artistName = normalizeMusicText(
      input.artistName || album.artistName,
      "歌手名称",
      120,
      true,
    );
    const coverUrl = normalizeMusicUrl(
      input.coverUrl || album.coverUrl,
      "单曲封面",
    );
    const genre = normalizeMusicText(
      input.genre || album.genre || "未分类",
      "流派",
      80,
    );
    const audioUrl = normalizeMusicUrl(input.audioUrl, "音频地址");
    const status = input.status === "published" ? "published" : "draft";
    if (status === "published" && !audioUrl) {
      throw new ValidationError("公开单曲必须先上传音频");
    }
    const durationSeconds = Math.min(
      86_400,
      Math.max(0, Math.round(Number(input.durationSeconds) || 0)),
    );
    const trackNumber = Math.min(
      999,
      Math.max(1, Math.round(Number(input.trackNumber) || album.tracks.length + 1)),
    );
    const lyricsLrc = normalizeLrc(input.lyricsLrc);
    const translationLrc = normalizeLrc(input.translationLrc);
    const id = `track_${randomUUID()}`;
    const timestamp = nowIso();
    this.db
      .prepare(
        `INSERT INTO music_tracks (
          id, album_id, title, artist_name, cover_url, genre, audio_url,
          duration_seconds, track_number, lyrics_lrc, translation_lrc,
          status, created_at, updated_at, version
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      )
      .run(
        id,
        albumId,
        title,
        artistName,
        coverUrl,
        genre,
        audioUrl,
        durationSeconds,
        trackNumber,
        lyricsLrc,
        translationLrc,
        status,
        timestamp,
        timestamp,
      );
    this.audit("music.track.create", username, { albumId, trackId: id });
    return this.getAdminMusicAlbum(albumId);
  }

  updateMusicTrack(id, input, expectedVersion, username = "admin") {
    const row = this.db
      .prepare(
        `SELECT t.*, a.slug AS album_slug, a.title AS album_title
         FROM music_tracks t
         JOIN music_albums a ON a.id = t.album_id
         WHERE t.id = ? AND t.deleted_at IS NULL AND a.deleted_at IS NULL`,
      )
      .get(id);
    const current = rowToMusicTrack(row);
    if (!current) throw new NotFoundError("单曲不存在");
    if (Number(expectedVersion) !== current.version) throw new ConflictError();

    const title =
      input.title !== undefined
        ? normalizeMusicText(input.title, "单曲名称", 180, true)
        : current.title;
    const artistName =
      input.artistName !== undefined
        ? normalizeMusicText(input.artistName, "歌手名称", 120, true)
        : current.artistName;
    const coverUrl =
      input.coverUrl !== undefined
        ? normalizeMusicUrl(input.coverUrl, "单曲封面")
        : current.coverUrl;
    const genre =
      input.genre !== undefined
        ? normalizeMusicText(input.genre || "未分类", "流派", 80)
        : current.genre;
    const audioUrl =
      input.audioUrl !== undefined
        ? normalizeMusicUrl(input.audioUrl, "音频地址")
        : current.audioUrl;
    const status =
      input.status !== undefined
        ? input.status === "published"
          ? "published"
          : "draft"
        : current.status;
    if (status === "published" && !audioUrl) {
      throw new ValidationError("公开单曲必须先上传音频");
    }
    const durationSeconds =
      input.durationSeconds !== undefined
        ? Math.min(
            86_400,
            Math.max(0, Math.round(Number(input.durationSeconds) || 0)),
          )
        : current.durationSeconds;
    const trackNumber =
      input.trackNumber !== undefined
        ? Math.min(
            999,
            Math.max(1, Math.round(Number(input.trackNumber) || 1)),
          )
        : current.trackNumber;
    const lyricsLrc =
      input.lyricsLrc !== undefined
        ? normalizeLrc(input.lyricsLrc)
        : current.lyricsLrc;
    const translationLrc =
      input.translationLrc !== undefined
        ? normalizeLrc(input.translationLrc)
        : current.translationLrc;

    const result = this.db
      .prepare(
        `UPDATE music_tracks SET
          title = ?, artist_name = ?, cover_url = ?, genre = ?, audio_url = ?,
          duration_seconds = ?, track_number = ?, lyrics_lrc = ?,
          translation_lrc = ?, status = ?, updated_at = ?,
          version = version + 1
         WHERE id = ? AND version = ? AND deleted_at IS NULL`,
      )
      .run(
        title,
        artistName,
        coverUrl,
        genre,
        audioUrl,
        durationSeconds,
        trackNumber,
        lyricsLrc,
        translationLrc,
        status,
        nowIso(),
        id,
        current.version,
      );
    if (result.changes !== 1) throw new ConflictError();
    this.audit("music.track.update", username, {
      albumId: current.albumId,
      trackId: id,
      version: current.version + 1,
    });
    return this.getAdminMusicAlbum(current.albumId);
  }

  deleteMusicTrack(id, expectedVersion, username = "admin") {
    const row = this.db
      .prepare("SELECT * FROM music_tracks WHERE id = ? AND deleted_at IS NULL")
      .get(id);
    const current = rowToMusicTrack(row);
    if (!current) throw new NotFoundError("单曲不存在");
    if (Number(expectedVersion) !== current.version) throw new ConflictError();
    const timestamp = nowIso();
    this.db
      .prepare(
        `UPDATE music_tracks
         SET deleted_at = ?, updated_at = ?, version = version + 1
         WHERE id = ? AND version = ?`,
      )
      .run(timestamp, timestamp, id, current.version);
    this.audit("music.track.delete", username, {
      albumId: current.albumId,
      trackId: id,
    });
    return this.getAdminMusicAlbum(current.albumId);
  }

  listPublicMusicPlaylists() {
    return this.db
      .prepare(
        `SELECT p.*,
                (SELECT COUNT(*) FROM music_playlist_tracks t
                  WHERE t.playlist_id = p.id AND t.deleted_at IS NULL) AS track_count
         FROM music_playlists p
         WHERE p.status = 'published' AND p.deleted_at IS NULL
         ORDER BY p.sort_order ASC, p.updated_at DESC, p.created_at DESC`,
      )
      .all()
      .map(rowToMusicPlaylist);
  }

  listAdminMusicPlaylists() {
    return this.db
      .prepare(
        `SELECT p.*,
                (SELECT COUNT(*) FROM music_playlist_tracks t
                  WHERE t.playlist_id = p.id AND t.deleted_at IS NULL) AS track_count
         FROM music_playlists p
         WHERE p.deleted_at IS NULL
         ORDER BY p.sort_order ASC, p.updated_at DESC, p.created_at DESC`,
      )
      .all()
      .map(rowToMusicPlaylist);
  }

  getMusicPlaylist(id, { publicOnly = false } = {}) {
    const row = this.db
      .prepare(
        `SELECT p.*,
                (SELECT COUNT(*) FROM music_playlist_tracks t
                  WHERE t.playlist_id = p.id AND t.deleted_at IS NULL) AS track_count
         FROM music_playlists p
         WHERE p.id = ? AND p.deleted_at IS NULL`,
      )
      .get(id);
    const playlist = rowToMusicPlaylist(row);
    if (!playlist) return null;
    if (publicOnly && playlist.status !== "published") return null;
    const tracks = this.db
      .prepare(
        `SELECT * FROM music_playlist_tracks
         WHERE playlist_id = ? AND deleted_at IS NULL
         ORDER BY position ASC, created_at ASC`,
      )
      .all(playlist.id)
      .map((trackRow) => rowToMusicPlaylistTrack(trackRow));
    return { ...playlist, tracks };
  }

  getPublicMusicPlaylistBySlug(slug) {
    const row = this.db
      .prepare(
        `SELECT p.*,
                (SELECT COUNT(*) FROM music_playlist_tracks t
                  WHERE t.playlist_id = p.id AND t.deleted_at IS NULL) AS track_count
         FROM music_playlists p
         WHERE p.slug = ? AND p.status = 'published' AND p.deleted_at IS NULL`,
      )
      .get(String(slug || ""));
    const playlist = rowToMusicPlaylist(row);
    if (!playlist) return null;
    const tracks = this.db
      .prepare(
        `SELECT * FROM music_playlist_tracks
         WHERE playlist_id = ? AND deleted_at IS NULL
         ORDER BY position ASC, created_at ASC`,
      )
      .all(playlist.id)
      .map((trackRow) => rowToMusicPlaylistTrack(trackRow));
    return { ...playlist, tracks };
  }

  createMusicPlaylist(input, username = "admin") {
    const title = normalizeMusicText(input.title, "歌单名称", 160, true);
    const slug = slugify(input.slug || title);
    const description = normalizeMusicText(input.description, "歌单简介", 5000);
    const coverUrl = normalizeMusicUrl(input.coverUrl, "封面地址");
    const sortOrder = Number.isFinite(Number(input.sortOrder))
      ? Number(input.sortOrder)
      : 0;
    const status = input.status === "published" ? "published" : "draft";
    const id = `playlist_${randomUUID()}`;
    const timestamp = nowIso();
    try {
      this.db
        .prepare(
          `INSERT INTO music_playlists (
            id, slug, title, description, cover_url, sort_order, status,
            created_at, updated_at, version
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        )
        .run(
          id,
          slug,
          title,
          description,
          coverUrl,
          sortOrder,
          status,
          timestamp,
          timestamp,
        );
    } catch (error) {
      if (String(error.message).includes("UNIQUE")) {
        throw new ConflictError("这个歌单地址已被使用");
      }
      throw error;
    }
    this.audit("music.playlist.create", username, { playlistId: id, slug });
    return this.getMusicPlaylist(id);
  }

  updateMusicPlaylist(id, input, expectedVersion, username = "admin") {
    const current = this.getMusicPlaylist(id);
    if (!current) throw new NotFoundError("歌单不存在");
    if (Number(expectedVersion) !== current.version) throw new ConflictError();

    const title =
      input.title !== undefined
        ? normalizeMusicText(input.title, "歌单名称", 160, true)
        : current.title;
    const slug =
      input.slug !== undefined ? slugify(input.slug || title) : current.slug;
    const description =
      input.description !== undefined
        ? normalizeMusicText(input.description, "歌单简介", 5000)
        : current.description;
    const coverUrl =
      input.coverUrl !== undefined
        ? normalizeMusicUrl(input.coverUrl, "封面地址")
        : current.coverUrl;
    const sortOrder =
      input.sortOrder !== undefined && Number.isFinite(Number(input.sortOrder))
        ? Number(input.sortOrder)
        : current.sortOrder;
    const status =
      input.status !== undefined
        ? input.status === "published"
          ? "published"
          : "draft"
        : current.status;

    try {
      const result = this.db
        .prepare(
          `UPDATE music_playlists SET
            slug = ?, title = ?, description = ?, cover_url = ?, sort_order = ?,
            status = ?, updated_at = ?, version = version + 1
           WHERE id = ? AND version = ? AND deleted_at IS NULL`,
        )
        .run(
          slug,
          title,
          description,
          coverUrl,
          sortOrder,
          status,
          nowIso(),
          id,
          current.version,
        );
      if (result.changes !== 1) throw new ConflictError();
    } catch (error) {
      if (String(error.message).includes("UNIQUE")) {
        throw new ConflictError("这个歌单地址已被使用");
      }
      throw error;
    }
    this.audit("music.playlist.update", username, {
      playlistId: id,
      version: current.version + 1,
    });
    return this.getMusicPlaylist(id);
  }

  deleteMusicPlaylist(id, expectedVersion, username = "admin") {
    const current = this.getMusicPlaylist(id);
    if (!current) throw new NotFoundError("歌单不存在");
    if (Number(expectedVersion) !== current.version) throw new ConflictError();
    const timestamp = nowIso();
    this.db
      .prepare(
        `UPDATE music_playlists
         SET deleted_at = ?, updated_at = ?, version = version + 1
         WHERE id = ? AND version = ?`,
      )
      .run(timestamp, timestamp, id, current.version);
    this.db
      .prepare(
        `UPDATE music_playlist_tracks
         SET deleted_at = ?, updated_at = ?, version = version + 1
         WHERE playlist_id = ? AND deleted_at IS NULL`,
      )
      .run(timestamp, timestamp, id);
    this.audit("music.playlist.delete", username, { playlistId: id });
    return { id };
  }

  createMusicPlaylistTrack(playlistId, input, username = "admin") {
    const playlist = this.getMusicPlaylist(playlistId);
    if (!playlist) throw new NotFoundError("歌单不存在");
    const title = normalizeMusicText(input.title, "曲目名称", 200, true);
    const artistName = normalizeMusicText(input.artistName, "歌手名称", 200);
    const albumTitle = normalizeMusicText(input.albumTitle, "所属专辑", 200);
    const coverUrl = normalizeMusicUrl(input.coverUrl, "封面地址");
    const audioUrl = normalizePlaylistAudioUrl(input.audioUrl, "音频地址");
    const genre = normalizeMusicText(input.genre, "流派", 80);
    const lyricsLrc = String(input.lyricsLrc ?? "").slice(0, 40000);
    const translationLrc = String(input.translationLrc ?? "").slice(0, 40000);
    const durationSeconds = Math.max(0, Math.round(Number(input.durationSeconds) || 0));
    const position = Number.isFinite(Number(input.position))
      ? Math.max(1, Math.round(Number(input.position)))
      : playlist.tracks.length + 1;
    const nextPosition =
      input.position === undefined
        ? (this.db
            .prepare(
              `SELECT COALESCE(MAX(position), 0) + 1 AS next
               FROM music_playlist_tracks
               WHERE playlist_id = ? AND deleted_at IS NULL`,
            )
            .get(playlistId).next ?? position)
        : position;
    const id = `pltrack_${randomUUID()}`;
    const timestamp = nowIso();
    this.db
      .prepare(
        `INSERT INTO music_playlist_tracks (
          id, playlist_id, position, title, artist_name, album_title, cover_url,
          audio_url, source, external_id, genre, duration_seconds, lyrics_lrc,
          translation_lrc, created_at, updated_at, version
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      )
      .run(
        id,
        playlistId,
        nextPosition,
        title,
        artistName,
        albumTitle,
        coverUrl,
        audioUrl,
        normalizePlaylistSource(input.source),
        normalizeMusicText(input.externalId, "外部 ID", 120),
        genre,
        durationSeconds,
        lyricsLrc,
        translationLrc,
        timestamp,
        timestamp,
      );
    this.audit("music.playlist.track.create", username, {
      playlistId,
      trackId: id,
    });
    return this.getMusicPlaylist(playlistId);
  }

  updateMusicPlaylistTrack(id, input, expectedVersion, username = "admin") {
    const row = this.db
      .prepare(
        "SELECT * FROM music_playlist_tracks WHERE id = ? AND deleted_at IS NULL",
      )
      .get(id);
    const current = rowToMusicPlaylistTrack(row);
    if (!current) throw new NotFoundError("曲目不存在");
    if (Number(expectedVersion) !== current.version) throw new ConflictError();

    const title =
      input.title !== undefined
        ? normalizeMusicText(input.title, "曲目名称", 200, true)
        : current.title;
    const artistName =
      input.artistName !== undefined
        ? normalizeMusicText(input.artistName, "歌手名称", 200)
        : current.artistName;
    const albumTitle =
      input.albumTitle !== undefined
        ? normalizeMusicText(input.albumTitle, "所属专辑", 200)
        : current.albumTitle;
    const coverUrl =
      input.coverUrl !== undefined
        ? normalizeMusicUrl(input.coverUrl, "封面地址")
        : current.coverUrl;
    const audioUrl =
      input.audioUrl !== undefined
        ? normalizePlaylistAudioUrl(input.audioUrl, "音频地址")
        : current.audioUrl;
    const genre =
      input.genre !== undefined
        ? normalizeMusicText(input.genre, "流派", 80)
        : current.genre;
    const lyricsLrc =
      input.lyricsLrc !== undefined
        ? String(input.lyricsLrc).slice(0, 40000)
        : current.lyricsLrc;
    const translationLrc =
      input.translationLrc !== undefined
        ? String(input.translationLrc).slice(0, 40000)
        : current.translationLrc;
    const durationSeconds =
      input.durationSeconds !== undefined
        ? Math.max(0, Math.round(Number(input.durationSeconds) || 0))
        : current.durationSeconds;
    const position =
      input.position !== undefined && Number.isFinite(Number(input.position))
        ? Math.max(1, Math.round(Number(input.position)))
        : current.position;

    const result = this.db
      .prepare(
        `UPDATE music_playlist_tracks SET
          position = ?, title = ?, artist_name = ?, album_title = ?, cover_url = ?,
          audio_url = ?, source = ?, external_id = ?, genre = ?, duration_seconds = ?,
          lyrics_lrc = ?, translation_lrc = ?, updated_at = ?, version = version + 1
         WHERE id = ? AND version = ? AND deleted_at IS NULL`,
      )
      .run(
        position,
        title,
        artistName,
        albumTitle,
        coverUrl,
        audioUrl,
        input.source !== undefined ? normalizePlaylistSource(input.source) : current.source,
        input.externalId !== undefined
          ? normalizeMusicText(input.externalId, "外部 ID", 120)
          : current.externalId,
        genre,
        durationSeconds,
        lyricsLrc,
        translationLrc,
        nowIso(),
        id,
        current.version,
      );
    if (result.changes !== 1) throw new ConflictError();
    this.audit("music.playlist.track.update", username, {
      playlistId: current.playlistId,
      trackId: id,
    });
    return this.getMusicPlaylist(current.playlistId);
  }

  deleteMusicPlaylistTrack(id, expectedVersion, username = "admin") {
    const row = this.db
      .prepare(
        "SELECT * FROM music_playlist_tracks WHERE id = ? AND deleted_at IS NULL",
      )
      .get(id);
    const current = rowToMusicPlaylistTrack(row);
    if (!current) throw new NotFoundError("曲目不存在");
    if (Number(expectedVersion) !== current.version) throw new ConflictError();
    const timestamp = nowIso();
    this.db
      .prepare(
        `UPDATE music_playlist_tracks
         SET deleted_at = ?, updated_at = ?, version = version + 1
         WHERE id = ? AND version = ?`,
      )
      .run(timestamp, timestamp, id, current.version);
    this.audit("music.playlist.track.delete", username, {
      playlistId: current.playlistId,
      trackId: id,
    });
    return this.getMusicPlaylist(current.playlistId);
  }

  reorderMusicPlaylistTracks(playlistId, orderedIds, username = "admin") {
    const playlist = this.getMusicPlaylist(playlistId);
    if (!playlist) throw new NotFoundError("歌单不存在");
    const ids = Array.isArray(orderedIds) ? orderedIds.map(String) : [];
    const known = new Set(playlist.tracks.map((track) => track.id));
    if (ids.length !== known.size || ids.some((id) => !known.has(id))) {
      throw new ValidationError("排序清单与歌单曲目不一致");
    }
    const timestamp = nowIso();
    const statement = this.db.prepare(
      `UPDATE music_playlist_tracks
       SET position = ?, updated_at = ?
       WHERE id = ? AND playlist_id = ? AND deleted_at IS NULL`,
    );
    this.db.exec("BEGIN IMMEDIATE");
    try {
      ids.forEach((trackId, index) => {
        statement.run(index + 1, timestamp, trackId, playlistId);
      });
      this.db
        .prepare(
          `UPDATE music_playlists
           SET updated_at = ?, version = version + 1
           WHERE id = ? AND deleted_at IS NULL`,
        )
        .run(timestamp, playlistId);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    this.audit("music.playlist.track.reorder", username, { playlistId });
    return this.getMusicPlaylist(playlistId);
  }

  getIntegrationSettings() {
    const row = this.db
      .prepare("SELECT value_json FROM site_settings WHERE key = 'music_integrations'")
      .get();
    const stored = row ? safeJson(row.value_json, {}) : {};
    return {
      neteaseApiBase: typeof stored.neteaseApiBase === "string" ? stored.neteaseApiBase : "",
    };
  }

  setIntegrationSettings(input, username = "admin") {
    const neteaseApiBase = String(input?.neteaseApiBase ?? "").trim();
    if (neteaseApiBase.length > 400) throw new ValidationError("接口地址过长");
    if (
      neteaseApiBase &&
      !/^https?:\/\/[^\s]+$/i.test(neteaseApiBase)
    ) {
      throw new ValidationError("接口地址必须是 http(s) 地址");
    }
    const value = { neteaseApiBase: neteaseApiBase.replace(/\/+$/, "") };
    this.db
      .prepare(
        `INSERT INTO site_settings (key, value_json, updated_at)
         VALUES ('music_integrations', ?, ?)
         ON CONFLICT(key) DO UPDATE
           SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      )
      .run(JSON.stringify(value), nowIso());
    this.audit("music.integrations.update", username, {});
    return value;
  }

  // ── 中文维基词表 ──
  listAllWikiTerms() {
    return this.db
      .prepare(
        `SELECT term, page_title, page_id, priority
         FROM wiki_terms
         WHERE status = 'enabled'
         ORDER BY priority DESC, length(term) DESC`,
      )
      .all()
      .map((row) => ({
        term: row.term,
        pageTitle: row.page_title,
        pageId: row.page_id ?? null,
        priority: Number(row.priority ?? 0),
      }));
  }

  listWikiTerms() {
    return this.db
      .prepare(
        `SELECT w.term, w.page_title, w.page_id, w.priority
         FROM wiki_terms w
         LEFT JOIN wiki_term_blocklist b ON b.term = w.term
         WHERE w.status = 'enabled' AND b.term IS NULL
         ORDER BY w.priority DESC, length(w.term) DESC`,
      )
      .all()
      .map((row) => ({
        term: row.term,
        pageTitle: row.page_title,
        pageId: row.page_id ?? null,
        priority: Number(row.priority ?? 0),
      }));
  }

  listWikiBlocklist() {
    return this.db
      .prepare("SELECT term, reason, created_at FROM wiki_term_blocklist ORDER BY created_at DESC")
      .all()
      .map((row) => ({ term: row.term, reason: row.reason, createdAt: row.created_at }));
  }

  replaceWikiTerms(items, username = "admin") {
    const timestamp = nowIso();
    const upsert = this.db.prepare(
      `INSERT INTO wiki_terms (term, page_title, page_id, status, priority, updated_at)
       VALUES (?, ?, ?, 'enabled', ?, ?)
       ON CONFLICT(term) DO UPDATE SET
         page_title = excluded.page_title,
         page_id = excluded.page_id,
         status = 'enabled',
         priority = excluded.priority,
         updated_at = excluded.updated_at`,
    );
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db
        .prepare("UPDATE wiki_terms SET status = 'disabled', updated_at = ?")
        .run(timestamp);
      for (const item of items) {
        upsert.run(
          item.term,
          item.pageTitle,
          item.pageId ?? null,
          Number(item.priority) || 0,
          timestamp,
        );
      }
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    this.audit("wiki.terms.replace", username, { count: items.length });
    return this.listWikiTerms();
  }

  addWikiBlocklist(term, reason = "", username = "admin") {
    const value = String(term || "").trim().slice(0, 60);
    if (!value) throw new ValidationError("词条不能为空");
    this.db
      .prepare(
        `INSERT INTO wiki_term_blocklist (term, reason, created_at)
         VALUES (?, ?, ?)
         ON CONFLICT(term) DO UPDATE SET reason = excluded.reason`,
      )
      .run(value, String(reason || "").slice(0, 200), nowIso());
    this.audit("wiki.blocklist.add", username, { term: value });
    return this.listWikiBlocklist();
  }

  addWikiBlocklistMany(terms, reason = "", username = "admin") {
    const values = [...new Set(
      terms
        .map((term) => String(term || "").trim().slice(0, 60))
        .filter(Boolean),
    )];
    if (values.length === 0) return this.listWikiBlocklist();
    const insert = this.db.prepare(
      `INSERT INTO wiki_term_blocklist (term, reason, created_at)
       VALUES (?, ?, ?)
       ON CONFLICT(term) DO UPDATE SET reason = excluded.reason`,
    );
    const timestamp = nowIso();
    this.db.exec("BEGIN IMMEDIATE");
    try {
      for (const term of values) {
        insert.run(term, String(reason || "").slice(0, 200), timestamp);
      }
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    this.audit("wiki.blocklist.add_many", username, { count: values.length });
    return this.listWikiBlocklist();
  }

  removeWikiBlocklist(term, username = "admin") {
    this.db.prepare("DELETE FROM wiki_term_blocklist WHERE term = ?").run(String(term || "").trim());
    this.audit("wiki.blocklist.remove", username, { term: String(term || "") });
    return this.listWikiBlocklist();
  }

  listDetectedWikiTerms() {
    return this.db
      .prepare(
        `SELECT w.term, w.page_title, w.page_id, w.priority,
                COUNT(DISTINCT w.post_id) AS post_count
         FROM post_wiki_terms w
         LEFT JOIN wiki_term_blocklist b ON b.term = w.term
         WHERE b.term IS NULL
         GROUP BY w.term, w.page_title, w.page_id, w.priority
         ORDER BY post_count DESC, length(w.term) DESC, w.term ASC`,
      )
      .all()
      .map((row) => ({
        term: row.term,
        pageTitle: row.page_title,
        pageId: row.page_id ?? null,
        priority: Number(row.priority ?? 0),
        postCount: Number(row.post_count ?? 0),
      }));
  }

  listPostWikiTerms(postId) {
    return this.db
      .prepare(
        `SELECT w.term, w.page_title, w.page_id, w.priority, w.position
         FROM post_wiki_terms w
         LEFT JOIN wiki_term_blocklist b ON b.term = w.term
         WHERE w.post_id = ? AND b.term IS NULL
         ORDER BY w.position ASC, length(w.term) DESC`,
      )
      .all(postId)
      .map((row) => ({
        term: row.term,
        pageTitle: row.page_title,
        pageId: row.page_id ?? null,
        priority: Number(row.priority ?? 0),
        position: Number(row.position ?? 0),
      }));
  }

  replacePostWikiTerms(postId, items, username = "wiki-scanner") {
    const timestamp = nowIso();
    const insertPostTerm = this.db.prepare(
      `INSERT INTO post_wiki_terms (
        post_id, term, page_title, page_id, position, priority, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const upsertTerm = this.db.prepare(
      `INSERT INTO wiki_terms (term, page_title, page_id, status, priority, updated_at)
       VALUES (?, ?, ?, 'enabled', ?, ?)
       ON CONFLICT(term) DO UPDATE SET
         page_title = excluded.page_title,
         page_id = excluded.page_id,
         status = 'enabled',
         priority = excluded.priority,
         updated_at = excluded.updated_at`,
    );
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.prepare("DELETE FROM post_wiki_terms WHERE post_id = ?").run(postId);
      for (const item of items) {
        const position = Number(item.position) || 0;
        const priority = Number(item.priority) || 0;
        insertPostTerm.run(
          postId,
          item.term,
          item.pageTitle,
          item.pageId ?? null,
          position,
          priority,
          timestamp,
          timestamp,
        );
        upsertTerm.run(
          item.term,
          item.pageTitle,
          item.pageId ?? null,
          priority,
          timestamp,
        );
      }
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    this.audit("wiki.post_terms.replace", username, {
      postId,
      count: items.length,
    });
    return this.listPostWikiTerms(postId);
  }

  getPostWikiScan(postId) {
    const row = this.db
      .prepare("SELECT * FROM post_wiki_scans WHERE post_id = ?")
      .get(postId);
    if (!row) return null;
    return {
      postId: row.post_id,
      sourceHash: row.source_hash,
      status: row.status,
      scannedAt: row.scanned_at,
      error: row.error,
    };
  }

  setPostWikiScan(postId, sourceHash, status = "ready", error = "") {
    this.db
      .prepare(
        `INSERT INTO post_wiki_scans (post_id, source_hash, status, scanned_at, error)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(post_id) DO UPDATE SET
           source_hash = excluded.source_hash,
           status = excluded.status,
           scanned_at = excluded.scanned_at,
           error = excluded.error`,
      )
      .run(postId, sourceHash, status, nowIso(), String(error || "").slice(0, 500));
  }

  getWikiEntry(pageTitle) {
    const row = this.db
      .prepare("SELECT * FROM wiki_entries WHERE page_title = ?")
      .get(pageTitle);
    if (!row) return null;
    return {
      pageTitle: row.page_title,
      displayTitle: row.display_title,
      description: row.description,
      extract: row.extract,
      thumbnailUrl: row.thumbnail_url,
      sourceUrl: row.source_url,
      licenseName: row.license_name,
      licenseUrl: row.license_url,
      fetchedAt: row.fetched_at,
      expiresAt: row.expires_at,
    };
  }

  upsertWikiEntry(entry) {
    this.db
      .prepare(
        `INSERT INTO wiki_entries (
          page_title, display_title, description, extract, thumbnail_url,
          source_url, license_name, license_url, fetched_at, expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(page_title) DO UPDATE SET
          display_title = excluded.display_title,
          description = excluded.description,
          extract = excluded.extract,
          thumbnail_url = excluded.thumbnail_url,
          source_url = excluded.source_url,
          license_name = excluded.license_name,
          license_url = excluded.license_url,
          fetched_at = excluded.fetched_at,
          expires_at = excluded.expires_at`,
      )
      .run(
        entry.pageTitle,
        entry.displayTitle,
        entry.description,
        entry.extract,
        entry.thumbnailUrl,
        entry.sourceUrl,
        entry.licenseName,
        entry.licenseUrl,
        entry.fetchedAt,
        entry.expiresAt,
      );
    return this.getWikiEntry(entry.pageTitle);
  }

  // ── GitHub 评论 ──
  upsertCommentUser(profile) {
    const timestamp = nowIso();
    const existing = this.db
      .prepare("SELECT * FROM comment_users WHERE github_id = ?")
      .get(profile.githubId);
    if (existing) {
      this.db
        .prepare(
          `UPDATE comment_users SET login = ?, name = ?, avatar_url = ?, last_seen_at = ?
           WHERE id = ?`,
        )
        .run(profile.login, profile.name || "", profile.avatarUrl || "", timestamp, existing.id);
      return this.getCommentUser(existing.id);
    }
    const id = `cuser_${randomUUID()}`;
    this.db
      .prepare(
        `INSERT INTO comment_users (
          id, github_id, login, name, avatar_url, github_created_at, status, created_at, last_seen_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
      )
      .run(
        id,
        profile.githubId,
        profile.login,
        profile.name || "",
        profile.avatarUrl || "",
        profile.githubCreatedAt || null,
        timestamp,
        timestamp,
      );
    return this.getCommentUser(id);
  }

  getCommentUser(id) {
    const row = this.db.prepare("SELECT * FROM comment_users WHERE id = ?").get(id);
    if (!row) return null;
    return {
      id: row.id,
      githubId: row.github_id,
      login: row.login,
      name: row.name,
      avatarUrl: row.avatar_url,
      githubCreatedAt: row.github_created_at,
      status: row.status,
      createdAt: row.created_at,
      lastSeenAt: row.last_seen_at,
    };
  }

  setCommentUserStatus(id, status, username = "admin") {
    if (!["active", "banned"].includes(status)) {
      throw new ValidationError("无效的用户状态");
    }
    const next = status;
    this.db.prepare("UPDATE comment_users SET status = ? WHERE id = ?").run(next, id);
    if (next === "banned") {
      this.db
        .prepare("UPDATE comments SET status = 'hidden', updated_at = ? WHERE user_id = ? AND status = 'pending'")
        .run(nowIso(), id);
    }
    this.audit("comments.user.status", username, { userId: id, status: next });
    return this.getCommentUser(id);
  }

  createCommentSession(tokenHash, userId, ttlMs = 30 * 24 * 3600 * 1000) {
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO comment_sessions (token_hash, user_id, created_at, last_seen, expires_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(tokenHash, userId, now, now, now + ttlMs);
  }

  getCommentSession(tokenHash) {
    const row = this.db
      .prepare("SELECT * FROM comment_sessions WHERE token_hash = ? AND expires_at > ?")
      .get(tokenHash, Date.now());
    if (!row) return null;
    this.db.prepare("UPDATE comment_sessions SET last_seen = ? WHERE token_hash = ?").run(Date.now(), tokenHash);
    return { userId: row.user_id, expiresAt: row.expires_at };
  }

  deleteCommentSession(tokenHash) {
    this.db.prepare("DELETE FROM comment_sessions WHERE token_hash = ?").run(tokenHash);
  }

  createOauthState(state, codeVerifier, returnTo, ttlMs = 10 * 60 * 1000) {
    const now = Date.now();
    this.db.prepare("DELETE FROM oauth_states WHERE expires_at <= ?").run(now);
    this.db
      .prepare(
        "INSERT INTO oauth_states (state, code_verifier, return_to, created_at, expires_at) VALUES (?, ?, ?, ?, ?)",
      )
      .run(state, codeVerifier, returnTo, now, now + ttlMs);
  }

  consumeOauthState(state) {
    const row = this.db
      .prepare("SELECT * FROM oauth_states WHERE state = ? AND expires_at > ?")
      .get(String(state || ""), Date.now());
    if (!row) return null;
    this.db.prepare("DELETE FROM oauth_states WHERE state = ?").run(row.state);
    return { codeVerifier: row.code_verifier, returnTo: row.return_to };
  }

  createComment({
    postId,
    channel,
    userId,
    parentId,
    bodyMarkdown,
    annotationThreadId = null,
    annotationQuote = "",
    status = "pending",
  }) {
    const id = `comment_${randomUUID()}`;
    const timestamp = nowIso();
    this.db
      .prepare(
        `INSERT INTO comments (
          id, post_id, channel, parent_id, user_id, body_markdown, body_html,
          annotation_thread_id, annotation_quote, status, created_at, updated_at, version
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      )
      .run(
        id,
        postId,
        channel,
        parentId || null,
        userId,
        bodyMarkdown,
        renderMarkdown(bodyMarkdown),
        annotationThreadId,
        annotationQuote,
        status,
        timestamp,
        timestamp,
      );
    return this.getComment(id);
  }

  getComment(id) {
    const row = this.db
      .prepare(
        `SELECT c.*, u.login, u.name AS user_name, u.avatar_url
         FROM comments c JOIN comment_users u ON u.id = c.user_id
         WHERE c.id = ? AND c.deleted_at IS NULL`,
      )
      .get(id);
    return row ? this.rowToComment(row) : null;
  }

  rowToComment(row, { includeBody = true } = {}) {
    return {
      id: row.id,
      postId: row.post_id,
      parentId: row.parent_id,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      version: row.version,
      bodyMarkdown: includeBody ? row.body_markdown : "",
      bodyHtml: includeBody ? row.body_html : "",
      annotationThreadId: row.annotation_thread_id || null,
      annotationQuote: row.annotation_quote || "",
      user: {
        id: row.user_id,
        login: row.login,
        name: row.user_name || row.login,
        avatarUrl: row.avatar_url,
      },
    };
  }

  listComments(postId, limit = 100) {
    const safeLimit = Math.min(200, Math.max(1, Number(limit) || 100));
    return this.db
      .prepare(
        `SELECT c.*, u.login, u.name AS user_name, u.avatar_url
         FROM comments c JOIN comment_users u ON u.id = c.user_id
         WHERE c.post_id = ? AND c.status = 'visible' AND c.deleted_at IS NULL
         ORDER BY c.created_at ASC LIMIT ?`,
      )
      .all(postId, safeLimit)
      .map((row) => this.rowToComment(row));
  }

  hasVisibleComment(userId) {
    const row = this.db
      .prepare(
        `SELECT 1 AS ok
         FROM comments
         WHERE user_id = ? AND status = 'visible' AND deleted_at IS NULL
         LIMIT 1`,
      )
      .get(userId);
    return Boolean(row);
  }

  countUserComments(userId) {
    return this.db
      .prepare("SELECT COUNT(*) AS count FROM comments WHERE user_id = ? AND deleted_at IS NULL")
      .get(userId).count;
  }

  listAdminComments({ status = "", limit = 100, channel = "" } = {}) {
    const clauses = ["c.deleted_at IS NULL"];
    const params = [];
    if (status && status !== "all") {
      clauses.push("c.status = ?");
      params.push(status);
    }
    if (channel) {
      clauses.push("p.channel = ?");
      params.push(channel);
    }
    params.push(Math.min(200, Math.max(1, Number(limit) || 100)));
    return this.db
      .prepare(
        `SELECT c.*, u.login, u.name AS user_name, u.avatar_url, u.status AS user_status,
                p.title AS post_title, p.slug AS post_slug
         FROM comments c
         JOIN comment_users u ON u.id = c.user_id
         JOIN posts p ON p.id = c.post_id
         WHERE ${clauses.join(" AND ")}
         ORDER BY c.created_at DESC LIMIT ?`,
      )
      .all(...params)
      .map((row) => {
        const comment = this.rowToComment(row);
        return {
          ...comment,
          postTitle: row.post_title,
          postSlug: row.post_slug,
          user: {
            ...comment.user,
            status: row.user_status,
          },
        };
      });
  }

  setCommentStatus(id, status, username = "admin") {
    if (!["pending", "visible", "hidden"].includes(status)) {
      throw new ValidationError("无效的评论状态");
    }
    const next = status;
    const row = this.db.prepare("SELECT * FROM comments WHERE id = ? AND deleted_at IS NULL").get(id);
    if (!row) throw new NotFoundError("评论不存在");
    this.db
      .prepare("UPDATE comments SET status = ?, updated_at = ?, version = version + 1 WHERE id = ?")
      .run(next, nowIso(), id);
    this.audit("comments.status", username, { commentId: id, status: next });
    return this.getComment(id);
  }

  deleteOwnComment(id, userId) {
    const row = this.db.prepare("SELECT * FROM comments WHERE id = ? AND deleted_at IS NULL").get(id);
    if (!row) throw new NotFoundError("评论不存在");
    if (row.user_id !== userId) throw new ConflictError("只能删除自己的评论");
    const timestamp = nowIso();
    this.db
      .prepare("UPDATE comments SET deleted_at = ?, updated_at = ?, version = version + 1 WHERE id = ?")
      .run(timestamp, timestamp, id);
  }

  // ── 文章段落批注 ──
  getAnnotationThread(id) {
    const row = this.db
      .prepare(
        `SELECT t.*,
                COUNT(DISTINCT m.user_id) AS participant_count,
                COUNT(m.id) AS message_count
         FROM annotation_threads t
         LEFT JOIN annotation_messages m
           ON m.thread_id = t.id
          AND m.status = 'visible'
          AND m.deleted_at IS NULL
         WHERE t.id = ?
         GROUP BY t.id`,
      )
      .get(id);
    if (!row) return null;
    return rowToAnnotationThread(row, this.listAnnotationMessages(id));
  }

  getAnnotationThreadByHash(postId, selectorHash) {
    const row = this.db
      .prepare(
        "SELECT id FROM annotation_threads WHERE post_id = ? AND selector_hash = ?",
      )
      .get(postId, selectorHash);
    return row ? this.getAnnotationThread(row.id) : null;
  }

  listAnnotationThreads(postId, limit = 200) {
    const safeLimit = Math.min(300, Math.max(1, Number(limit) || 200));
    const rows = this.db
      .prepare(
        `SELECT t.*,
                COUNT(DISTINCT m.user_id) AS participant_count,
                COUNT(m.id) AS message_count
         FROM annotation_threads t
         LEFT JOIN annotation_messages m
           ON m.thread_id = t.id
          AND m.status = 'visible'
          AND m.deleted_at IS NULL
         WHERE t.post_id = ? AND t.status = 'visible'
         GROUP BY t.id
         HAVING COUNT(m.id) > 0
         ORDER BY t.created_at ASC
         LIMIT ?`,
      )
      .all(postId, safeLimit);
    return rows.map((row) =>
      rowToAnnotationThread(row, this.listAnnotationMessages(row.id)),
    );
  }

  listAnnotationMessages(threadId, limit = 300) {
    const safeLimit = Math.min(500, Math.max(1, Number(limit) || 300));
    return this.db
      .prepare(
        `SELECT m.*, u.login, u.name AS user_name, u.avatar_url
         FROM annotation_messages m
         JOIN comment_users u ON u.id = m.user_id
         WHERE m.thread_id = ? AND m.status = 'visible' AND m.deleted_at IS NULL
         ORDER BY m.created_at ASC
         LIMIT ?`,
      )
      .all(threadId, safeLimit)
      .map((row) => rowToAnnotationMessage(row));
  }

  createOrGetAnnotationThread({
    postId,
    channel,
    selectorHash,
    quote,
    prefix,
    suffix,
  }) {
    const existing = this.db
      .prepare(
        "SELECT * FROM annotation_threads WHERE post_id = ? AND selector_hash = ?",
      )
      .get(postId, selectorHash);
    const timestamp = nowIso();
    if (existing) {
      if (existing.status !== "visible") {
        this.db
          .prepare(
            "UPDATE annotation_threads SET status = 'visible', updated_at = ? WHERE id = ?",
          )
          .run(timestamp, existing.id);
      }
      return this.getAnnotationThread(existing.id);
    }
    const id = `annotation_${randomUUID()}`;
    this.db
      .prepare(
        `INSERT INTO annotation_threads (
          id, post_id, channel, selector_hash, quote, prefix, suffix, status,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'visible', ?, ?)`,
      )
      .run(
        id,
        postId,
        channel,
        selectorHash,
        quote,
        prefix,
        suffix,
        timestamp,
        timestamp,
      );
    return this.getAnnotationThread(id);
  }

  createAnnotationMessage({
    threadId,
    userId,
    bodyMarkdown,
    status = "visible",
  }) {
    const thread = this.db
      .prepare("SELECT * FROM annotation_threads WHERE id = ?")
      .get(threadId);
    if (!thread) throw new NotFoundError("批注不存在");
    const id = `annotation_message_${randomUUID()}`;
    const timestamp = nowIso();
    this.db
      .prepare(
        `INSERT INTO annotation_messages (
          id, thread_id, user_id, body_markdown, body_html, status,
          created_at, updated_at, version
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      )
      .run(
        id,
        threadId,
        userId,
        bodyMarkdown,
        renderMarkdown(bodyMarkdown),
        status,
        timestamp,
        timestamp,
      );
    this.db
      .prepare(
        "UPDATE annotation_threads SET status = 'visible', updated_at = ? WHERE id = ?",
      )
      .run(timestamp, threadId);
    return rowToAnnotationMessage(
      this.db
        .prepare(
          `SELECT m.*, u.login, u.name AS user_name, u.avatar_url
           FROM annotation_messages m
           JOIN comment_users u ON u.id = m.user_id
           WHERE m.id = ?`,
        )
        .get(id),
    );
  }

  deleteOwnAnnotationMessage(id, userId) {
    const row = this.db
      .prepare(
        "SELECT * FROM annotation_messages WHERE id = ? AND deleted_at IS NULL",
      )
      .get(id);
    if (!row) throw new NotFoundError("批注留言不存在");
    if (row.user_id !== userId) throw new ConflictError("只能删除自己的批注留言");
    const timestamp = nowIso();
    this.db
      .prepare(
        "UPDATE annotation_messages SET deleted_at = ?, updated_at = ?, version = version + 1 WHERE id = ?",
      )
      .run(timestamp, timestamp, id);
    const remaining = this.db
      .prepare(
        `SELECT 1 AS ok
         FROM annotation_messages
         WHERE thread_id = ? AND status = 'visible' AND deleted_at IS NULL
         LIMIT 1`,
      )
      .get(row.thread_id);
    if (!remaining) {
      this.db
        .prepare(
          "UPDATE annotation_threads SET status = 'hidden', updated_at = ? WHERE id = ?",
        )
        .run(timestamp, row.thread_id);
    }
  }

  // ── 文章翻译 ──
  getPostTranslation(postId, lang) {
    const row = this.db
      .prepare("SELECT * FROM post_translations WHERE post_id = ? AND lang = ?")
      .get(postId, lang);
    if (!row) return null;
    return {
      postId: row.post_id,
      lang: row.lang,
      sourceHash: row.source_hash,
      title: row.title,
      description: row.description,
      bodyMarkdown: row.body_markdown,
      model: row.model,
      status: row.status,
      translatedAt: row.translated_at,
    };
  }

  listPostTranslations(postId) {
    return this.db
      .prepare("SELECT lang, source_hash, translated_at, status FROM post_translations WHERE post_id = ?")
      .all(postId)
      .map((row) => ({
        lang: row.lang,
        sourceHash: row.source_hash,
        translatedAt: row.translated_at,
        status: row.status,
      }));
  }

  upsertPostTranslation({ postId, lang, sourceHash, title, description, bodyMarkdown, model, status = "ready" }) {
    this.db
      .prepare(
        `INSERT INTO post_translations (
          post_id, lang, source_hash, title, description, body_markdown, model, status, translated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(post_id, lang) DO UPDATE SET
          source_hash = excluded.source_hash,
          title = excluded.title,
          description = excluded.description,
          body_markdown = excluded.body_markdown,
          model = excluded.model,
          status = excluded.status,
          translated_at = excluded.translated_at`,
      )
      .run(postId, lang, sourceHash, title, description, bodyMarkdown, model, status, nowIso());
  }

  listTechPostsForTranslation() {
    return this.db
      .prepare(
        `SELECT id, title, excerpt, body_markdown, updated_at
         FROM posts
         WHERE channel = 'tech' AND status = 'published' AND deleted_at IS NULL
         ORDER BY updated_at DESC`,
      )
      .all()
      .map((row) => ({
        id: row.id,
        title: row.title,
        description: row.excerpt,
        bodyMarkdown: row.body_markdown,
        updatedAt: row.updated_at,
      }));
  }

  listTechPostsForWikiScan(limit = 100) {
    return this.db
      .prepare(
        `SELECT id, slug, title, excerpt, body_markdown, updated_at
         FROM posts
         WHERE channel = 'tech' AND status = 'published' AND deleted_at IS NULL
         ORDER BY updated_at DESC
         LIMIT ?`,
      )
      .all(Math.min(500, Math.max(1, Number(limit) || 100)))
      .map((row) => ({
        id: row.id,
        slug: row.slug,
        title: row.title,
        description: row.excerpt,
        bodyMarkdown: row.body_markdown,
        updatedAt: row.updated_at,
      }));
  }

  addMedia(record) {
    const id = `media_${randomUUID()}`;
    this.db
      .prepare(
        `INSERT INTO media (
          id, filename, original_name, mime_type, kind, bytes, width, height, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        record.filename,
        record.originalName,
        record.mimeType,
        record.kind,
        record.bytes,
        record.width ?? null,
        record.height ?? null,
        nowIso(),
      );
    return this.getMedia(id);
  }

  listMedia(limit = 100) {
    return this.db
      .prepare("SELECT * FROM media ORDER BY created_at DESC LIMIT ?")
      .all(Math.min(200, Math.max(1, Number(limit) || 100)))
      .map(rowToMedia);
  }

  getMedia(id) {
    return rowToMedia(
      this.db.prepare("SELECT * FROM media WHERE id = ?").get(id),
    );
  }

  findMediaReferences(id) {
    const media = this.getMedia(id);
    if (!media) throw new NotFoundError("媒体文件不存在");
    const needle = `%${media.url}%`;
    const posts = this.db
      .prepare(
        `SELECT id, title FROM posts
         WHERE deleted_at IS NULL
           AND (cover_url = ? OR body_markdown LIKE ? OR body_html LIKE ?)
         ORDER BY updated_at DESC`,
      )
      .all(media.url, needle, needle);
    const collections = this.db
      .prepare(
        `SELECT id, title FROM collections
         WHERE deleted_at IS NULL AND cover_url = ?
         ORDER BY updated_at DESC`,
      )
      .all(media.url);
    const albums = this.db
      .prepare(
        `SELECT id, title FROM music_albums
         WHERE deleted_at IS NULL AND cover_url = ?
         ORDER BY updated_at DESC`,
      )
      .all(media.url);
    const tracks = this.db
      .prepare(
        `SELECT id, title FROM music_tracks
         WHERE deleted_at IS NULL AND (cover_url = ? OR audio_url = ?)
         ORDER BY updated_at DESC`,
      )
      .all(media.url, media.url);
    return {
      total:
        posts.length + collections.length + albums.length + tracks.length,
      posts,
      collections,
      albums,
      tracks,
    };
  }

  deleteMedia(id, username = "admin") {
    const media = this.getMedia(id);
    if (!media) throw new NotFoundError("媒体文件不存在");
    this.db.prepare("DELETE FROM media WHERE id = ?").run(id);
    this.audit("media.delete", username, { mediaId: id, filename: media.filename });
    return media;
  }

  getTagDetails(tag, channel = "personal") {
    const safeTag = String(tag || "").trim().slice(0, 24);
    if (!safeTag) throw new NotFoundError("标签不存在");
    const data = this.listPublished({ tag: safeTag, limit: 50, channel });
    if (data.total === 0) throw new NotFoundError("标签不存在");
    return {
      tag: safeTag,
      count: data.total,
      posts: data.posts,
      description: `关于「${safeTag}」的文章、记录与阶段性思考。`,
    };
  }

  markDuePosts() {
    const now = nowIso();
    this.db
      .prepare(
        "UPDATE posts SET status = 'published', updated_at = ? WHERE status = 'scheduled' AND published_at IS NOT NULL AND published_at <= ? AND deleted_at IS NULL",
      )
      .run(now, now);
  }

  listPublished({
    limit = 20,
    offset = 0,
    tag = "",
    q = "",
    channel = "personal",
  } = {}) {
    this.markDuePosts();
    const clauses = [
      "deleted_at IS NULL",
      "channel = ?",
      "status = 'published'",
      "published_at IS NOT NULL",
      "published_at <= ?",
    ];
    const params = [channel, nowIso()];
    if (tag) {
      clauses.push("tags_json LIKE ? ESCAPE '\\'");
      params.push(`%\"${escapeLike(tag.replaceAll('"', ''))}\"%`);
    }
    if (q) {
      clauses.push("(title LIKE ? OR excerpt LIKE ?)");
      params.push(`%${q}%`, `%${q}%`);
    }
    const safeLimit = Math.min(50, Math.max(1, Number(limit) || 20));
    const safeOffset = Math.max(0, Number(offset) || 0);
    params.push(safeLimit, safeOffset);
    const rows = this.db
      .prepare(
        `SELECT * FROM posts WHERE ${clauses.join(" AND ")} ORDER BY featured DESC, published_at DESC LIMIT ? OFFSET ?`,
      )
      .all(...params);
    const total = this.db
      .prepare(`SELECT COUNT(*) AS count FROM posts WHERE ${clauses.join(" AND ")}`)
      .get(...params.slice(0, -2)).count;
    return {
      posts: rows.map((row) => rowToPost(row, { includeBody: false })),
      total,
      limit: safeLimit,
      offset: safeOffset,
    };
  }

  getPublishedBySlug(slug, channel = "personal") {
    this.markDuePosts();
    const row = this.db
      .prepare(
        "SELECT * FROM posts WHERE slug = ? AND channel = ? AND status = 'published' AND published_at <= ? AND deleted_at IS NULL",
      )
      .get(slug, channel, nowIso());
    return rowToPost(row);
  }

  listAdmin({ status = "", q = "", limit = 100, channel = "personal" } = {}) {
    const clauses = ["deleted_at IS NULL"];
    const params = [channel];
    clauses.push("channel = ?");
    if (status && status !== "all") {
      clauses.push("status = ?");
      params.push(status);
    }
    if (q) {
      clauses.push("(title LIKE ? OR excerpt LIKE ? OR slug LIKE ?)");
      params.push(`%${q}%`, `%${q}%`, `%${q}%`);
    }
    const safeLimit = Math.min(200, Math.max(1, Number(limit) || 100));
    params.push(safeLimit);
    const rows = this.db
      .prepare(
        `SELECT * FROM posts WHERE ${clauses.join(" AND ")} ORDER BY updated_at DESC LIMIT ?`,
      )
      .all(...params);
    return rows.map((row) => rowToPost(row, { includeBody: false }));
  }

  getAdminById(id, channel = null) {
    const row = this.db
      .prepare(
        "SELECT * FROM posts WHERE id = ? AND deleted_at IS NULL AND (? IS NULL OR channel = ?)",
      )
      .get(id, channel, channel);
    return rowToPost(row);
  }

  getAdminBySlug(slug, channel = null) {
    const row = this.db
      .prepare(
        "SELECT * FROM posts WHERE slug = ? AND deleted_at IS NULL AND (? IS NULL OR channel = ?)",
      )
      .get(slug, channel, channel);
    return rowToPost(row);
  }

  saveRevision(post, username) {
    this.db
      .prepare(
        "INSERT INTO post_revisions (post_id, version, snapshot_json, created_at, created_by) VALUES (?, ?, ?, ?, ?)",
      )
      .run(post.id, post.version, revisionSnapshot(post), nowIso(), username);
    this.db
      .prepare(
        `DELETE FROM post_revisions
         WHERE post_id = ? AND id NOT IN (
           SELECT id FROM post_revisions WHERE post_id = ? ORDER BY id DESC LIMIT 20
         )`,
      )
      .run(post.id, post.id);
  }

  createPost(input, username = "admin", channel = "personal") {
    const normalized = normalizePostInput(input, { partial: false });
    const timestamp = nowIso();
    const id = `post_${randomUUID()}`;
    const title = normalized.title;
    const slug = normalized.slug || slugify(title);
    const bodyMarkdown = normalized.bodyMarkdown || "";
    const bodyHtml = renderMarkdown(bodyMarkdown);
    const description =
      normalized.description || excerptFromMarkdown(bodyMarkdown);
    const status = normalized.status || "draft";
    const publishedAt =
      normalized.publishedAt ??
      (status === "published" ? timestamp : null);

    try {
      this.db
        .prepare(
          `INSERT INTO posts (
            id, slug, channel, title, excerpt, body_markdown, body_html, cover_url,
            tags_json, status, featured, published_at, created_at, updated_at,
            version, reading_minutes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        )
        .run(
          id,
          slug,
          channel,
          title,
          description,
          bodyMarkdown,
          bodyHtml,
          normalized.coverUrl || "",
          JSON.stringify(normalized.tags || []),
          status,
          normalized.featured ? 1 : 0,
          publishedAt,
          timestamp,
          timestamp,
          readingMinutes(bodyMarkdown),
        );
    } catch (error) {
      if (String(error.message).includes("UNIQUE")) {
        throw new ConflictError("这个文章地址已被使用");
      }
      throw error;
    }

    this.audit("post.create", username, { postId: id, slug });
    return this.getAdminById(id);
  }

  updatePost(id, input, expectedVersion, username = "admin") {
    const current = this.getAdminById(id);
    if (!current) throw new NotFoundError();
    if (Number(expectedVersion) !== current.version) throw new ConflictError();

    const normalized = normalizePostInput(input, { partial: true });
    const merged = {
      title: normalized.title ?? current.title,
      slug: normalized.slug ?? current.slug,
      description: normalized.description ?? current.description,
      bodyMarkdown: normalized.bodyMarkdown ?? current.bodyMarkdown,
      bodyHtml:
        normalized.bodyMarkdown !== undefined
          ? renderMarkdown(normalized.bodyMarkdown)
          : current.bodyHtml,
      coverUrl: normalized.coverUrl ?? current.coverUrl,
      tags: normalized.tags ?? current.tags,
      status: normalized.status ?? current.status,
      featured: normalized.featured ?? current.featured,
      publishedAt: normalized.publishedAt ?? current.publishedAt,
    };
    if (!merged.description) {
      merged.description = excerptFromMarkdown(merged.bodyMarkdown);
    }
    if (merged.status === "published" && !merged.publishedAt) {
      merged.publishedAt = nowIso();
    }
    const updatedAt = nowIso();

    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.saveRevision(current, username);
      const result = this.db
        .prepare(
          `UPDATE posts SET
            slug = ?, title = ?, excerpt = ?, body_markdown = ?, body_html = ?,
            cover_url = ?, tags_json = ?, status = ?, featured = ?,
            published_at = ?, updated_at = ?, version = version + 1,
            reading_minutes = ?
          WHERE id = ? AND version = ? AND deleted_at IS NULL`,
        )
        .run(
          merged.slug,
          merged.title,
          merged.description,
          merged.bodyMarkdown,
          merged.bodyHtml,
          merged.coverUrl || "",
          JSON.stringify(merged.tags),
          merged.status,
          merged.featured ? 1 : 0,
          merged.publishedAt,
          updatedAt,
          readingMinutes(merged.bodyMarkdown),
          id,
          current.version,
        );
      if (result.changes !== 1) throw new ConflictError();
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      if (String(error.message).includes("UNIQUE")) {
        throw new ConflictError("这个文章地址已被使用");
      }
      throw error;
    }

    this.audit("post.update", username, { postId: id, version: current.version + 1 });
    return this.getAdminById(id);
  }

  setStatus(id, status, expectedVersion, username, publishedAt) {
    return this.updatePost(
      id,
      {
        status,
        expectedVersion,
        ...(publishedAt !== undefined ? { publishedAt } : {}),
      },
      expectedVersion,
      username,
    );
  }

  duplicatePost(id, username = "admin") {
    const source = this.getAdminById(id);
    if (!source) throw new NotFoundError();
    return this.createPost(
      {
        title: `${source.title}（副本）`,
        slug: `${source.slug}-copy-${Date.now().toString(36)}`,
        description: source.description,
        bodyMarkdown: source.bodyMarkdown,
        coverUrl: source.coverUrl,
        tags: source.tags,
        status: "draft",
      },
      username,
      source.channel || "personal",
    );
  }

  deletePost(id, expectedVersion, username = "admin") {
    const current = this.getAdminById(id);
    if (!current) throw new NotFoundError();
    if (Number(expectedVersion) !== current.version) throw new ConflictError();
    const timestamp = nowIso();
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.saveRevision(current, username);
      this.db
        .prepare(
          "UPDATE posts SET deleted_at = ?, updated_at = ?, version = version + 1 WHERE id = ? AND version = ?",
        )
        .run(timestamp, timestamp, id, current.version);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    this.audit("post.delete", username, { postId: id });
  }

  listRevisions(id) {
    return this.db
      .prepare(
        "SELECT id, version, created_at, created_by FROM post_revisions WHERE post_id = ? ORDER BY id DESC LIMIT 20",
      )
      .all(id)
      .map((row) => ({
        id: row.id,
        version: row.version,
        createdAt: row.created_at,
        createdBy: row.created_by,
      }));
  }

  restoreRevision(id, revisionId, expectedVersion, username = "admin") {
    const current = this.getAdminById(id);
    if (!current) throw new NotFoundError();
    if (Number(expectedVersion) !== current.version) throw new ConflictError();
    const revision = this.db
      .prepare("SELECT snapshot_json FROM post_revisions WHERE id = ? AND post_id = ?")
      .get(revisionId, id);
    if (!revision) throw new NotFoundError("历史版本不存在");
    const snapshot = safeJson(revision.snapshot_json, null);
    if (!snapshot) throw new NotFoundError("历史版本已损坏");
    return this.updatePost(
      id,
      {
        title: snapshot.title,
        slug: snapshot.slug,
        description: snapshot.description,
        bodyMarkdown: snapshot.bodyMarkdown,
        coverUrl: snapshot.coverUrl,
        tags: snapshot.tags,
        status: snapshot.status,
        featured: snapshot.featured,
        publishedAt: snapshot.publishedAt,
        expectedVersion,
      },
      expectedVersion,
      username,
    );
  }

  createSession({ tokenHash, username, csrfToken, now, expiresAt }) {
    this.db
      .prepare(
        "INSERT INTO admin_sessions (token_hash, username, csrf_token, created_at, last_seen, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(tokenHash, username, csrfToken, now, now, expiresAt);
  }

  getSession(tokenHash) {
    return (
      this.db
        .prepare("SELECT * FROM admin_sessions WHERE token_hash = ?")
        .get(tokenHash) || null
    );
  }

  touchSession(tokenHash, now) {
    this.db
      .prepare("UPDATE admin_sessions SET last_seen = ? WHERE token_hash = ?")
      .run(now, tokenHash);
  }

  deleteSession(tokenHash) {
    this.db.prepare("DELETE FROM admin_sessions WHERE token_hash = ?").run(tokenHash);
  }

  checkLoginBlock(ipHash, username, now) {
    const row = this.db
      .prepare(
        "SELECT failures, window_start, blocked_until FROM auth_attempts WHERE ip_hash = ? AND username = ?",
      )
      .get(ipHash, username);
    if (!row) return null;
    if (row.blocked_until > now) return Math.ceil((row.blocked_until - now) / 1000);
    return null;
  }

  recordLoginFailure(ipHash, username, now) {
    const windowMs = 15 * 60 * 1000;
    const blockMs = 15 * 60 * 1000;
    const row = this.db
      .prepare(
        "SELECT failures, window_start, blocked_until FROM auth_attempts WHERE ip_hash = ? AND username = ?",
      )
      .get(ipHash, username);
    if (!row || now - row.window_start > windowMs) {
      this.db
        .prepare(
          `INSERT INTO auth_attempts (ip_hash, username, failures, window_start, blocked_until)
           VALUES (?, ?, 1, ?, 0)
           ON CONFLICT(ip_hash, username) DO UPDATE SET failures = 1, window_start = excluded.window_start, blocked_until = 0`,
        )
        .run(ipHash, username, now);
      return 0;
    }
    const failures = row.failures + 1;
    const blockedUntil = failures >= 5 ? now + blockMs : 0;
    this.db
      .prepare(
        "UPDATE auth_attempts SET failures = ?, blocked_until = ? WHERE ip_hash = ? AND username = ?",
      )
      .run(failures, blockedUntil, ipHash, username);
    return blockedUntil ? Math.ceil(blockMs / 1000) : 0;
  }

  clearLoginFailures(ipHash, username) {
    this.db
      .prepare("DELETE FROM auth_attempts WHERE ip_hash = ? AND username = ?")
      .run(ipHash, username);
  }

  audit(event, username, metadata = {}, context = {}) {
    this.db
      .prepare(
        "INSERT INTO admin_audit (event, username, ip_hash, user_agent, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(
        event,
        username || null,
        context.ipHash || null,
        String(context.userAgent || "").slice(0, 500),
        JSON.stringify(metadata),
        nowIso(),
      );
  }

  cleanup(now = Date.now()) {
    this.db.prepare("DELETE FROM admin_sessions WHERE expires_at <= ?").run(now);
    this.db
      .prepare("DELETE FROM auth_attempts WHERE window_start < ?")
      .run(now - 24 * 60 * 60 * 1000);
    this.db
      .prepare("DELETE FROM post_revisions WHERE created_at < ?")
      .run(new Date(now - 365 * 24 * 60 * 60 * 1000).toISOString());
  }
}
