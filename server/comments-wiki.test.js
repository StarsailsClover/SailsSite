import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { SiteDatabase } from "./db.js";

test("comment trust, moderation and wiki blocklist", () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), "sails-site-comments-"));
  const db = new SiteDatabase(path.join(temp, "site.db"));
  try {
    const post = db.createPost(
      {
        title: "Tech post",
        slug: "tech-post",
        bodyMarkdown: "Body",
        status: "published",
        publishedAt: new Date().toISOString(),
      },
      "tester",
      "tech",
    );
    const user = db.upsertCommentUser({
      githubId: 101,
      login: "commenter",
      name: "Commenter",
      avatarUrl: "",
    });
    const first = db.createComment({
      postId: post.id,
      channel: "tech",
      userId: user.id,
      bodyMarkdown: "First",
      status: "pending",
    });
    assert.equal(db.hasVisibleComment(user.id), false);
    assert.deepEqual(db.listComments(post.id), []);

    db.setCommentStatus(first.id, "visible", "admin");
    assert.equal(db.hasVisibleComment(user.id), true);
    assert.equal(db.listComments(post.id).length, 1);

    const adminComments = db.listAdminComments({
      status: "all",
      channel: "tech",
    });
    assert.equal(adminComments[0].postSlug, "tech-post");
    assert.equal(adminComments[0].user.status, "active");

    db.setCommentUserStatus(user.id, "banned", "admin");
    assert.equal(db.getCommentUser(user.id).status, "banned");

    db.replaceWikiTerms(
      [
        { term: "逆向工程", pageTitle: "逆向工程", priority: 10 },
        { term: "内核", pageTitle: "内核", priority: 5 },
      ],
      "admin",
    );
    assert.equal(db.listWikiTerms().length, 2);
    db.addWikiBlocklist("内核", "常见词", "admin");
    assert.deepEqual(db.listWikiTerms().map((item) => item.term), ["逆向工程"]);

    db.replaceWikiTerms(
      [{ term: "逆向工程", pageTitle: "逆向工程", priority: 10 }],
      "admin",
    );
    assert.deepEqual(db.listWikiTerms().map((item) => item.term), ["逆向工程"]);
    db.removeWikiBlocklist("内核", "admin");
    assert.deepEqual(
      db.listWikiTerms().map((item) => item.term),
      ["逆向工程"],
    );
  } finally {
    db.close();
    rmSync(temp, { recursive: true, force: true });
  }
});
