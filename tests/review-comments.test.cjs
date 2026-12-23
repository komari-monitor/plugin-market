const { test } = require("node:test");
const assert = require("node:assert/strict");
const { feedback, publish, reviewMarker, allAcceptable, mergeReleaseUpdate } = require("../scripts/review-comments.cjs");

const kind = "plugin";
const bot = { login: "github-actions[bot]" };
const repository = { full_name: "org/market", default_branch: "main" };
const context = { repo: { owner: "org", repo: "market" }, payload: { repository } };
function review(verdict) {
  return `### ${verdict} · Demo \`1.0\`

> 💬 仅在 PR 展示的锐评

| 审核项目 | 结果 |
| --- | --- |
| 可疑行为 | 见下文 |

**审核意见**

请确认数据接收方。
说明见 \`README.md:2\`。
@user ![img](https://example.org/) <img>`;
}

function fixture() {
  const pull = {
    user: bot, state: "open", base: { ref: "main" }, head: {
      sha: "current", ref: "bot/" + kind + "-submission-71", repo: repository,
    },
    body: `Closes #71\n\n<!-- ${kind}-submission-issue: 71 -->`,
  };
  const issue = { state: "open", labels: [{ name: kind + "-submission" }] };
  const comments = { 71: [], 72: [] };
  const writes = [];
  const issues = {
    get: ({ issue_number }) => { assert.equal(issue_number, 71); return { data: issue }; },
    listComments() {},
    createComment({ issue_number, body }) {
      const id = writes.length + 1;
      const data = { id, user: bot, body, html_url: "https://example.org/comment/" + id };
      comments[issue_number].push(data);
      writes.push(id);
      return { data };
    },
    updateComment({ comment_id, body }) {
      const data = Object.values(comments).flat().find(c => c.id === comment_id);
      data.body = body;
      writes.push(comment_id);
      return { data };
    },
  };
  const github = {
    rest: { issues, pulls: { get: () => ({ data: pull }) } },
    paginate: (_, { issue_number }) => comments[issue_number],
  };
  const send = (text, sha = "current") => publish(github, context, 72, sha, reviewMarker + "\n" + text, text);
  return { pull, issue, comments, writes, send };
}

test("send only actionable feedback, update one bot reply, mark a later pass", async () => {
  const { send, comments, writes } = fixture();
  const yellow = review("🟡 需要人工复核");
  await send(yellow);
  assert.match(comments[72][0].body, /锐评/);
  assert.match(comments[71][0].body, /请确认数据接收方/);
  assert.match(comments[71][0].body, /README.md:2/);
  assert.match(comments[71][0].body, /PR #72.*https:\/\/example.org\/comment\/1/);
  assert.doesNotMatch(comments[71][0].body, /锐评|审核项目|@user|!\[|<img/);
  await send(yellow);
  assert.equal(writes.length, 2);
  await send(review("🔴 阻止上架"));
  assert.match(comments[71][0].body, /阻止上架/);
  await send("");
  assert.match(comments[71][0].body, /阻止上架/);
  await send(review("🟢 可接受"));
  assert.equal(comments[71].length, 1);
  assert.match(comments[71][0].body, /当前没有需要补充/);
  assert.doesNotMatch(comments[71][0].body, /阻止上架/);
});

test("ignore ordinary passes, prose, incomplete reviews and batches", async () => {
  const { send, comments, pull } = fixture();
  await send(review("🟢 可接受") + " 正文中提到阻止上架");
  await send("审核未完成，需要人工复核");
  await send(review("🔴 阻止上架") + "\n" + review("🟢 可接受"));
  pull.head.ref = "bot/update-" + kind + "-releases";
  await send(review("🔴 阻止上架"));
  assert.equal(comments[71].length, 0);
  assert.equal(comments[72].length, 1);
  assert.equal(feedback("### 🟡 需要人工复核 · Demo\n缺少意见"), null);
});

test("never write stale PRs or wrong submission issues", async () => {
  const { send, issue, pull, comments } = fixture();
  const text = review("🔴 阻止上架");
  assert.equal(await send(text, "old"), false);
  pull.state = "closed";
  assert.equal(await send(text), false);
  assert.equal(comments[72].length, 0);
  pull.state = "open";
  issue.state = "closed";
  await send(text);
  issue.state = "open";
  issue.pull_request = {};
  await send(text);
  delete issue.pull_request;
  issue.labels = [];
  await send(text);
  issue.labels = [{ name: kind + "-submission" }];
  pull.body = pull.body.replace("issue: 71", "issue: 70");
  await send(text);
  assert.equal(comments[71].length, 0);
});

test("ignore copied markers and reject untrusted PRs", async () => {
  const { send, pull, comments } = fixture();
  const text = review("🟡 需要人工复核");
  comments[71].push({ user: { login: "other" }, body: `<!-- ${kind}-ai-submission-feedback -->` });
  await send(text);
  assert.equal(comments[71].length, 2);
  assert.doesNotMatch(comments[71][0].body, /需要人工复核/);
  pull.head.repo = { full_name: "fork/market" };
  await assert.rejects(send(text));
});

test("allAcceptable requires every target to pass with matching versions", () => {
  const one = [{ short: "demo", version: "1.0.0" }];
  const two = [{ short: "a", version: "1.0.0" }, { short: "b", version: "2.0.0" }];
  assert.equal(allAcceptable("### 🟢 可接受 · Demo `1.0.0`\n\n**审核意见**\n\n通过。", one), true);
  assert.equal(
    allAcceptable("### 🟢 可接受 · 甲 `1.0.0`\n\n### 🟢 可接受 · 乙 `2.0.0`", two),
    true,
  );
  assert.equal(allAcceptable("### 🟢 可接受 · 甲 `1.0.0`", two), false);
  assert.equal(
    allAcceptable("### 🟢 可接受 · 甲 `1.0.0`\n\n### 🟡 需要人工复核 · 乙 `2.0.0`", two),
    false,
  );
  assert.equal(allAcceptable("### 🔴 可接受 · Demo `1.0.0`", one), false);
  assert.equal(allAcceptable("### 🟢 可接受 · Demo `1.0.1`", one), false);
  assert.equal(allAcceptable("可接受", one), false);
  assert.equal(allAcceptable("### 🟢 可接受 · Demo `1.0.0`", []), false);
});

test("mergeReleaseUpdate squash-merges only eligible release update PRs", async () => {
  const makeFixture = (overrides = {}) => {
    const pull = {
      user: bot,
      state: "open",
      draft: false,
      base: { ref: "main" },
      head: { sha: "current", ref: "bot/update-" + kind + "-releases", repo: repository },
      ...overrides.pull,
    };
    const files = overrides.files ?? [{ filename: "v1.json", status: "modified" }];
    const merges = [];
    const github = {
      rest: {
        pulls: {
          get: () => ({ data: pull }),
          listFiles() {},
          merge: (params) => {
            merges.push(params);
            if (overrides.mergeError) throw overrides.mergeError;
            return { data: { merged: true, sha: "merged-sha" } };
          },
        },
      },
      paginate: () => files,
    };
    return { github, pull, merges };
  };

  const ok = makeFixture();
  assert.deepEqual(await mergeReleaseUpdate(ok.github, context, 99, "current"), { merged: true, sha: "merged-sha" });
  assert.deepEqual(ok.merges, [{ owner: "org", repo: "market", pull_number: 99, sha: "current", merge_method: "squash" }]);

  const submission = makeFixture({ pull: { head: { sha: "current", ref: "bot/" + kind + "-submission-7", repo: repository } } });
  assert.equal((await mergeReleaseUpdate(submission.github, context, 99, "current")).merged, false);
  assert.equal(submission.merges.length, 0);

  const stale = makeFixture();
  assert.equal((await mergeReleaseUpdate(stale.github, context, 99, "old")).merged, false);
  assert.equal(stale.merges.length, 0);

  const draft = makeFixture({ pull: { draft: true } });
  assert.equal((await mergeReleaseUpdate(draft.github, context, 99, "current")).merged, false);
  assert.equal(draft.merges.length, 0);

  const extraFile = makeFixture({ files: [{ filename: "v1.json", status: "modified" }, { filename: "README.md", status: "modified" }] });
  assert.equal((await mergeReleaseUpdate(extraFile.github, context, 99, "current")).merged, false);
  assert.equal(extraFile.merges.length, 0);

  const conflict = makeFixture({ mergeError: Object.assign(new Error("Merge conflict"), { status: 405 }) });
  assert.deepEqual(await mergeReleaseUpdate(conflict.github, context, 99, "current"), { merged: false, reason: "Merge conflict" });

  const forbidden = makeFixture({ mergeError: Object.assign(new Error("Forbidden"), { status: 403 }) });
  await assert.rejects(mergeReleaseUpdate(forbidden.github, context, 99, "current"));
});
