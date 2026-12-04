# PR Dashboard – Design

Personal, single-screen GitHub dashboard for TheMann77, covering `communitiesuk/prsdb-webapp` and `communitiesuk/prsdb-infra`.

## Architecture
- React + TypeScript + Vite single-page app, hosted on GitHub Pages (deployed by a GitHub Actions workflow).
- The browser calls the GitHub GraphQL API directly. A personal access token (fine-grained, public-repo read only, or a classic token with no scopes) is pasted once and stored only in `localStorage`.
- "Me" = the token's `viewer.login`.
- Auto-refresh every minute (about 3 API points when nothing has changed), plus a manual refresh button. Refresh, settings and disconnect buttons ([Lucide](https://lucide.dev) icons) sit top right, to the left of the PRs raised / reviewed stats and lined up with their numbers. The refresh icon spins while loading.
- All settings (repos, people categories, thresholds, ignored users) live in `src/config.ts`. People categories and ignored users can be overridden per browser from the settings panel (stored in localStorage `pr-dashboard.settings.v1`). Changing categories only re-renders. Changing ignored users clears the PR detail cache and refetches, because ignored users are filtered out at fetch time. The settings panel has four tabs, in this order:
  - **Rules** – toggles for the status rules below (defaults in `defaultRules`): reactions address comments, bot threads need addressing, review requests need action, re-requests reopen a review, reactions answer replies, grey out PRs others have reviewed, grey out PRs assigned to others, ignore resolved threads, reacting to the latest covers earlier (all on), and draft replies count and lone comments count as reviews (both off). Rules only change how fetched data is presented, so no refetch is needed.
  - **Timings** – the ratio window (a refetch, as a longer window needs older PRs), the card-age amber/red days, and the Days since you reviewed amber/red days per category.
  - **Display** – "Split follows the ratio" (on by default; off keeps the columns 50/50) "Show cross-stacked PRs" (on by default) "Newest first" (off by default, so the oldest are listed first) and "Show Copilot chats" (off by default; see Copilot chats).
  - **People** – categories and ignored users.
  - "Reset to defaults" resets only the current tab. Settings missing from older saved settings fall back to their defaults.
  - Settings opens on Rules from the header. Small settings icons elsewhere open it at the relevant place: next to "My PRs" and "Others’ PRs" (Rules, scrolled to that section), after the ratio summary "N raised · N reviewed · last N working days" (Timings, the ratio window) and next to "Days since you reviewed" (People). The target section or setting’s label briefly lights up.

## Layout (fits 100vh, no page scroll; columns scroll internally if needed)
- **Top centre:** day of week (large) with the date below it.
- **Top left:** current ticket (highest PDJB ticket number across recent PR titles; see Cards for the format) and the latest PR number per repo.
- **Top right:** all-time PRs raised (open non-draft + merged) and all-time PRs reviewed (others' PRs with at least one review submitted by me).
- **Ratio slider:** reviewed ÷ raised over the last 5 working days (today plus the 4 previous weekdays).
  - Log scale: position = 0.5 + log2(r)/4, clamped to 0..1, so 0.5 → 25%, 1 → 50%, 2 → 75%.
  - Colour hue goes from green (r = 1) through yellow to orange (r = 0.5 or 2) to red (r ≤ 0.25 or ≥ 4). The track, dot, number and history graph all use the same scale.
  - Edge cases: raised = 0 and reviewed > 0 shows ∞ at the right; both = 0 shows "–" in neutral grey at the centre.
- **Columns:** my PRs on the left, others' PRs on the right. The split follows the slider position, clamped to 20–80%.
- **Ratio history:** a faint line drawn behind the columns using the slider's horizontal scale. Now is at the top, flowing out of the slider dot, and each earlier working day is further down, back to 20 working days ago at the bottom. Each point is the rolling 5-working-day ratio at the end of that day. Days with nothing raised or reviewed leave a gap. Faint horizontal lines every 5 working days are labelled "1 week ago", "2 weeks ago", … at the left edge (hidden behind cards where they overlap).
- **Narrow screens:** when the narrower column can't fit a card (250px plus padding), the columns stack: slider, then My PRs, then Others' PRs, all full width with no dashed divider. The ratio graph still sits behind them, and the page scrolls instead of the columns. Below 1000px the header puts the day on its own row; below 640px each header side gets its own row too.
- **Short screens:** up to 820px tall (e.g. laptops), the header, slider, column headings and leaderboard are tightened and cards are more compact (smaller padding and text), giving the PR columns more height. Up to 680px tall, card titles are one line (hover for the full title) and the weekday is smaller. Widths are unaffected.
- **Bottom – "Days since you reviewed":** for each person, working days since my last review of one of their PRs, sorted with the longest first. Clicking a person opens their open PRs (in the configured repos) in a GitHub search. Colours use per-category thresholds (green ≤ g, amber ≤ a, red beyond):
  - team devs 2/4
  - other devs 5/10
  - non-devs 10/20

## Statuses
Ignored users (e.g. `yiddisherkop`) are ignored everywhere. Bot (e.g. Copilot) inline review threads count towards "Comments to address" on my PRs; bot review summaries, bot top-level comments and bot reviews are otherwise ignored.

### My open PRs (first match wins)
1. **Draft** – `isDraft`.
2. **Queued** (orange) – in the merge queue (`isInMergeQueue`, from the summary query so it's always fresh).
3. **Comments to address** (action) – any of:
   - an unresolved review thread whose last comment is by someone else and isn't reacted to by me (rules can make resolved threads count, reactions not count, or bot comments not count);
   - a top-level comment from someone else, or a COMMENTED/CHANGES_REQUESTED review body from someone else, with no later top-level comment from me and no reaction from me. Review bodies are ignored when there are inline threads from the same reviewer within 2 hours (they're tracked per thread) or the reviewer has approved since.
4. **Ready** – approved (`reviewDecision = APPROVED`) and nothing outstanding.
- My PRs with merge conflicts (`mergeable = CONFLICTING`, from the summary query) also get a red **Conflicts** chip next to the status. GitHub computes mergeability lazily, so `UNKNOWN` shows no chip until a later refresh.
5. **Waiting on review** (dimmed) – everything else.

### Others' open, non-draft PRs (release and dependabot PRs included)
- **Review requested** (action, sky blue) – my review is requested (a pending request, from the summary query) and I haven't reviewed since. GitHub clears the request when I review, so a pending request alongside my review is a re-request and also counts (rule-controlled). If the review-request rule is off, a re-request makes it Available instead.
- **Available to review** – no submitted review by me or anyone else (other than the author or a bot).
- **Reviewing** (normal, amber) – would be available (or in review), but I'm one of the assignees (rule-controlled, on by default; when off, an assigned PR is Available). Also shown whenever I have a pending (started, unsubmitted) review, whatever else applies except Responses (rule-controlled, on by default). The summary query asks each open PR for my pending reviews (`reviews(states: PENDING, author: me) { totalCount }`, about 1 extra point per refresh), so this updates on every refresh even though starting a review doesn't change `updatedAt`.
- **In review** (dimmed) – would be available, but assigned to someone other than the author. Assignees come from the summary query.
- **Reviewed** (dimmed) – no submitted review by me, but someone else has reviewed it.
- Precedence: Responses, then Reviewing via a pending review, then Review requested, then Reviewed, Reviewing, In review and Available. Reviewed and In review can each be turned off in Rules.
- **Responses to my review** (action) – checked first. A reply by someone else (not a bot) in an unresolved thread I commented in, which I haven't reacted to, posted after both my latest comment in that thread and my latest review. This applies even if I only left comments without submitting a review. Draft comments in my pending review don't count until I submit it, since nobody else can see them. A draft reply in a thread where I've already published a comment only answers the response if the "Draft replies count" rule is on (off by default). The same rule decides whether my draft reply addresses a comment on my own PRs.
- "Reacting to the latest covers earlier" (on by default): reacting to the most recent comment from others in a thread counts for the earlier ones too. On my PRs this also applies to the PR conversation (top-level comments and review summaries) as one thread. With it off, every comment since my last reply needs its own reaction.
  - Reactions to my comments, top-level comments, new commits and resolved threads do not count. My reaction to a reply counts as answering it (rule-controlled).
- **Reviewed, awaiting response** (dimmed) – otherwise.

A review of mine only counts as submitted if it is an approval, a change request, a comment review with summary text, or a comment review submitted via "Finish your review". GitHub stores single inline comments and thread replies as comment reviews with no body too, so those count as comments only. The two are told apart by timing: a started review is created with its first draft comment, so it is submitted well after `createdAt`, while a standalone comment is created and submitted at once. Across 756 body-less comment reviews in both repos, 752 had a gap of 5 seconds or less and the other 4 (all multi-comment reviews) over 30 seconds, so the threshold is 10 seconds. Without a submitted review, the PR follows the Available / Reviewing / In review / Reviewed rules above. The "Lone comments count as reviews" rule makes any non-pending review of mine count. The reviewed-PR search keeps my lone comment times separately, so toggling it doesn't refetch. The same rule applies to every "reviewed" count: the all-time count, the ratio and its history, and "Days since you reviewed". The all-time count comes from the reviewed-PR search, which fetches up to 500 PRs.

### CI
Shown on every card from the last commit's `statusCheckRollup` (fetched in the summary query):
- red ❗ for FAILURE/ERROR
- orange spinner for PENDING/EXPECTED

## Cards
Each card shows the ticket number, PR title (without the ticket prefix), status chip, CI icon and raised time (small). A ticket is `PDJB`, any non-alphanumeric separators (or none), then a number, case-insensitive, so `PDJB-2156`, `Feat/pdjb 2030` and `[PDJB_1785]` all work. `PDJB-NONE`-style placeholders are also shown. The ticket and any branch-style prefix such as `Feat/` are stripped only when they lead the title. Clicking a card opens the PR. The raised time turns amber after 3 working days with no activity on the PR and red after 5 (activity = the PR's `updatedAt`, which reactions don't bump). Others' cards also show the author. Action cards have a thick accent left border, a tint and a glow. Other cards have a thin status-tinted border all round. Dimmed cards are faded. Cards are sorted action → normal → dimmed, then by when they were raised: oldest first by default, or newest first with the Display setting. Custom cards use the time they were added.

Stacked PRs (a PR whose base branch is another open PR's head branch in the same repo) are grouped in a plain container. They use the normal card layout with slightly less padding. The tip of the stack is at the top and the PR nearest the default branch is at the bottom. Links can pass through PRs that aren't shown, such as someone else's draft. A stack sits where its highest-sorted card would be. It spans one grid row per PR and uses CSS subgrid, so each card in the stack lines up with a row of the column grid. Branch names come from the summary query. Cross-stacked PRs: when a PR in one column sits on top of a PR from the other column, the lower PR also appears beneath it as a slim, dashed "linked" card showing ticket, status chip and author ("Me" for my PRs in the Others' column). Linked cards only appear below a full card from their own column, never above, and don't count towards the column totals. Others' draft PRs aren't fetched, so they never appear as linked cards.

Custom cards: each column header has a small **+** button that opens an "Add card" popup. A custom card has a column (either, switchable in the popup), an optional ticket, a user (free text with suggestions from known people, seen authors and me), a description, an optional link (shown as a small external-link icon that opens it) and a status. The status is any built-in status (which keeps its usual colour and emphasis) or a custom one with its own name, colour (9 theme swatches or any colour) and emphasis (Needs action / Normal / Dimmed). Custom statuses are saved for future cards when a card using them is saved (same name, ignoring case, updates the saved colour and emphasis), and stay available after their cards are deleted; hovering one in the picker shows an × to forget it. Four defaults are offered until forgotten: "QA comments" (pink, needs action, like Comments to address), "Waiting on QA" (slate, dimmed, like Waiting on review), "QA requested" (sky, needs action, like Review requested) and "QA'd · no responses" (slate, dimmed, like Reviewed · no responses). They are stored per browser in localStorage `pr-dashboard.customStatuses.v2`; the first time, this is seeded with the defaults plus the statuses saved under `v1` or used by existing cards. The card's time is when it was added (no inactivity colouring). Custom cards are sorted in with the PRs using the usual order, count towards the column's totals and "need action" count, and are marked by a small folded corner in their status colour. Clicking one reopens the popup to edit or delete it. They are stored per browser in localStorage `pr-dashboard.customCards.v1`.

## Copilot chats (opt-in, Chrome/Edge only)
Shows my local Copilot app chats for tickets that don't have a PR yet as cards in My PRs. In Settings → Display, "Choose folder" opens the browser's folder picker in **read-only** mode (`showDirectoryPicker({ mode: 'read' })`) for the `.copilot` folder in the user folder. The handle is kept in the site's IndexedDB; Chrome asks again for permission on later visits, shown as a "Connect chats" button in the My PRs header. The site never requests write access, so it can't change the chats.

Every 30s it reads `data.db` and `data.db-wal`, folds the committed WAL frames into an in-memory copy (checksums validated, torn frames ignored) and queries it with sql.js. A chat is shown if its workspace and session aren't archived, its project is one of the dashboard's repos, it isn't on main/master/the default branch, its name (workspace name, else session title) contains a ticket (`PDJB-2235: Description`; the ticket is stripped as for PR titles), it didn't create a PR, and no open PR has the same head branch (a PR for the same ticket on another branch doesn't hide it, as a ticket can have several PRs). Status, from the last 1MB of the session's `session-state/<id>/events.jsonl`:
- **Needs input** (action, amber): an `ask_user` call or permission request with no completion since. A new message or stopping the chat (`user.message`, `abort`) clears them; an app restart doesn't.
- **Waiting on Copilot** (dim, slate): otherwise, if the session is running: the app's `is_running` flag, or the event log shows a run in progress (a message or turn start not yet followed by a final reply, stop or shutdown). The flag alone can stay unset when a message is sent mid-run.
- **In progress** (normal, violet): otherwise.
Chat cards show the ticket, description, status, a bot icon and when the chat started, sort with the other cards and count towards the column and action counts. They aren't clickable; the tooltip shows the branch. A chat whose branch was made from an open PR's branch (the workspace's `last_diff_base_ref`, else `provisional_base_ref`, without `origin/`) sits on top of that PR's stack (making one if the PR was on its own), and the stack sorts by its best PR or chat. Chats made from another shown chat's branch chain onto it: the chain sits on the PR under its bottom chat, or forms a stack of its own if there isn't one in the column.

Stacks are one column, ordered so each card sits directly on what it's built on where possible. When several cards are built on the same one (a fork), PRs continue the stack before chats, then the oldest first; the others go above that branch with a small "↰ on PDJB-1234" label naming what they're built on. Cards built on the same PR but in different columns just show in their own column's stack. PRs from the other column are only added (as linked cards) when a card in the column is built on them. This relies on the app's undocumented storage, so may break if it changes; plan approvals aren't detected.

**Chats on PR cards.** A chat whose branch is an open PR's head branch, or that created a still-open PR, shows as a small inset pill inside that PR's card (in either column) while it needs input, is running, or has local changes that aren't on GitHub. A chat on the default branch (e.g. a review run from the main checkout) shows on the open PRs for the ticket in its name (those in its own repo if any) while it needs input or is running; the checkout's local changes aren't counted for it. The pill shows just a bot icon and one of the chat statuses above (no name); the tooltip has the chat's name and branch, plus "unpushed commits" or "uncommitted changes". A pill with more emphasis than its PR lifts the whole card to that emphasis (an action pill makes the card an action card, its border and glow in the pill's colour; the status chip keeps its own colour), so it counts towards the column's action count and sorts with it. Local changes:
- **Uncommitted**: the app's `workspace_changes_counts.stats_json` (`hasUncommitted` or non-zero counts).
- **Unpushed**: by default, guessed from the event log: a successful `git commit`/`rebase`/`merge`/`cherry-pick`/`reset`/`revert`/`am` sets it and a successful `git push` clears it (commits made outside Copilot or pushes that fail inside a chain are missed). For an exact answer, Settings → Display → Copilot chats → "Git folders (optional)" takes read-only access to a folder containing the repos (e.g. `IdeaProjects`); the workspace's repo path is matched to it by folder name and `refs/heads/<branch>` (or `packed-refs`) is compared with `refs/remotes/origin/<branch>`. If they differ, it's unpushed unless the local commit appears in origin's reflog (the branch is just behind).

## Data fetching
1. One summary query (aliases):
   - per repo: latest 50 PRs (for the ticket/PR numbers) and open PRs (light fields);
   - search counts for the all-time stats;
   - searches for my PRs created in the last 25 working days and the PRs I've reviewed (for the ratio, its history and the leaderboard).
2. A detail query per open PR (in parallel) for threads, comments, reactions and timeline, kept small (about 7 GraphQL points each).
   - Details are cached in `localStorage`, so they survive page reloads. They're refetched when the PR's `updatedAt` changes.
   - Reactions don't bump `updatedAt`, so PRs where reactions matter are also re-checked on a timer: on every refresh for PRs needing my action (Comments to address / Responses to my review), every 5 minutes for my other PRs, and every 30 minutes for others' PRs I've reviewed or commented on.
   - Others' PRs I'm not involved in are never re-checked on a timer.
   - Refreshes are skipped while the tab is hidden.
   - If GitHub reports the rate limit is used up, refreshes pause until its reset time, and the header shows when they'll resume. Details fetched before the failure are still saved.
   - Transient failures (network errors, 5xx, GraphQL timeouts / "Something went wrong") are retried twice, after 1s and 3s. If a PR's detail query still fails, its last cached details are used, so one PR doesn't fail the whole refresh.

## Future (supported by static hosting)
Expandable sections can be computed client-side from GitHub history.

## Testing
Pure logic (`src/logic/*`: dates, ratio and its history, statuses, leaderboard, tickets) is unit-tested with Vitest using fixtures.
