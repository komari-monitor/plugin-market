// Only the market bot's branch and submission marker can select a destination.
const kind = "plugin";
const bot = "github-actions[bot]";
const reviewMarker = `<!-- ${kind}-ai-package-review -->`;
const issueMarker = `<!-- ${kind}-ai-submission-feedback -->`;
const submission = new RegExp("^bot/" + kind + "-submission-([1-9][0-9]*)$");
const releaseBranch = "bot/update-" + kind + "-releases";

function checkPull(pull, repository) {
  if (pull.state !== "open" || pull.head.repo?.full_name !== repository.full_name ||
      pull.base.ref !== repository.default_branch || pull.user.login !== bot ||
      !(submission.test(pull.head.ref) || pull.head.ref === releaseBranch)) {
    throw new Error("Expected an open catalog PR from this repository's automation");
  }
}

function allAcceptable(review, targets) {
  if (!Array.isArray(targets) || targets.length === 0) return false;
  const text = (review || "").replace(/\r\n?/g, "\n").trim();
  const headings = [...text.matchAll(/^### +(🟢|🟡|🔴) *(可接受|需要人工复核|阻止上架) *· *(.+)$/gmu)];
  if (headings.length !== targets.length) return false;
  const expectedVersions = targets.map(t => typeof t?.version === "string" ? t.version.trim() : "");
  if (expectedVersions.some(v => !v)) return false;
  const actualVersions = [];
  for (const [, icon, verdict, title] of headings) {
    if (icon !== "🟢" || verdict !== "可接受") return false;
    const match = title.trim().match(/`([^`]+)`$/);
    if (!match) return false;
    actualVersions.push(match[1].trim());
  }
  expectedVersions.sort();
  actualVersions.sort();
  return expectedVersions.every((version, index) => version === actualVersions[index]);
}

async function mergeReleaseUpdate(github, context, number, head) {
  const repo = context.repo;
  const { data: pull } = await github.rest.pulls.get({ ...repo, pull_number: number });
  if (pull.state !== "open" || pull.draft || pull.head.sha !== head) {
    return { merged: false, reason: "PR closed, draft, or updated" };
  }
  checkPull(pull, context.payload.repository);
  if (pull.head.ref !== releaseBranch) {
    return { merged: false, reason: "Not a release update PR" };
  }
  const files = await github.paginate(github.rest.pulls.listFiles, {
    ...repo, pull_number: number, per_page: 100,
  });
  if (files.length !== 1 || files[0].filename !== "v1.json" || files[0].status !== "modified") {
    return { merged: false, reason: "PR changes files other than v1.json" };
  }
  try {
    const { data } = await github.rest.pulls.merge({
      ...repo, pull_number: number, sha: head, merge_method: "squash",
    });
    return { merged: Boolean(data?.merged), sha: data?.sha || "" };
  } catch (error) {
    if (error?.status === 405 || error?.status === 409) {
      return { merged: false, reason: error.message || `Merge rejected (${error.status})` };
    }
    throw error;
  }
}

function feedback(review) {
  // Read only a single package verdict, never a keyword in prose or the batch table.
  const text = (review || "").replace(/\r\n?/g, "\n").trim();
  const headings = [...text.matchAll(/^### +(?:🟢|🟡|🔴) *(可接受|需要人工复核|阻止上架) *· *(.+)$/gmu)];
  if (headings.length !== 1) return null;
  const [, verdict, title] = headings[0];
  const opinion = text.slice(headings[0].index).match(/^\*\*审核意见[：:]?\*\*[：:]?\s*([\s\S]+)$/m)?.[1]?.trim();
  if (!opinion) return null;
  return { verdict, title, opinion };
}

function safe(text) {
  // Keep filenames and lists readable, without forwarding mentions or embedded content.
  return text.replace(/@/g, "＠").replace(/</g, "&lt;").replace(/!/g, "！")
    .replace(/\[/g, "［").replace(/\]/g, "］").replace(/#(?=\d)/g, "＃");
}

function issueBody(result, number, url) {
  const { verdict, title, opinion } = result;
  const link = `[查看 PR #${number} 的完整审核](${url})`;
  if (verdict === "可接受") {
    return [issueMarker, "## 🟢 AI 复核更新", `${safe(title)} 的最新审核结论为「可接受」。当前没有需要补充说明的问题。`,
      `${link} · 是否上架由维护者决定。`].join("\n\n");
  }
  const icon = verdict === "阻止上架" ? "🔴" : "🟡";
  return [issueMarker, `## ${icon} AI 上架审核反馈 · ${verdict}`, safe(title),
    safe(opinion).split("\n").map(line => "> " + line).join("\n"),
    "请在本 Issue 回复上述问题。如已发布修订版，请注明版本和改动，方便维护者复核。",
    `${link} · 以上为 AI 静态审核意见，最终决定由维护者作出。`].join("\n\n");
}

async function upsert(github, repo, number, marker, body, create = true) {
  const issues = github.rest.issues;
  const params = { ...repo, issue_number: number };
  const comments = await github.paginate(issues.listComments, { ...params, per_page: 100 });
  const existing = comments.find(c => c.user?.login === bot && c.body?.startsWith(marker));
  if (existing) {
    if (existing.body === body) return existing;
    return (await issues.updateComment({ ...repo, comment_id: existing.id, body }))?.data;
  }
  if (create) return (await issues.createComment({ ...params, body }))?.data;
}

async function publish(github, context, number, head, body, review) {
  const repo = context.repo;
  const { data: pull } = await github.rest.pulls.get({ ...repo, pull_number: number });
  if (pull.state !== "open" || pull.head.sha !== head) return false;
  checkPull(pull, context.payload.repository);
  const comment = await upsert(github, repo, number, reviewMarker, body);
  const match = submission.exec(pull.head.ref);
  const result = feedback(review);
  if (!match || !result || !pull.body?.includes(`<!-- ${kind}-submission-issue: ${match[1]} -->`)) return true;

  const issueNumber = Number(match[1]);
  const { data: issue } = await github.rest.issues.get({ ...repo, issue_number: issueNumber });
  if (issue.state !== "open" || issue.pull_request ||
      !issue.labels.some(label => label.name === kind + "-submission")) return true;
  const message = issueBody(result, number, comment?.html_url || pull.html_url);
  await upsert(github, repo, issueNumber, issueMarker, message, result.verdict !== "可接受");
  return true;
}

module.exports = { checkPull, publish, reviewMarker, feedback, allAcceptable, mergeReleaseUpdate };
