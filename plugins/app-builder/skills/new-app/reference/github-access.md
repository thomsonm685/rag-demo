# GitHub access — the template repo is private

`thomsonm685/MERN-TEMPLATE` is a **private** repo. The clone in Phase 2 therefore needs
credentials on the machine, and so does installing the plugin in the first place. This is
the one step in the whole skill that can't be worked around with a retry: no access, no
template.

Two things make it less painful than it sounds:

- **It is once per machine, not once per app.** After setup the app has no GitHub
  dependency at all — Phase 2 strips `.git` and runs a fresh `git init`, so their project
  is a local repo with no remote.
- **Most people who get this far already have it**, because installing the plugin from
  Grimoire (also private) needed the same credentials.

---

## The preflight — five states, one fix each

Run this in Phase 0, alongside the `node`/`npm`/`git` checks. `git ls-remote` is the real
test: it asks GitHub the same question a clone does, in under a second, and writes nothing
to disk.

```bash
REPO=thomsonm685/MERN-TEMPLATE
if GIT_TERMINAL_PROMPT=0 git ls-remote -q "https://github.com/$REPO.git" HEAD >/dev/null 2>&1; then
  echo "github: OK (https)"
elif GIT_SSH_COMMAND="ssh -o BatchMode=yes" git ls-remote -q "git@github.com:$REPO.git" HEAD >/dev/null 2>&1; then
  echo "github: OK (ssh)"
elif ! command -v gh >/dev/null 2>&1; then
  echo "github: BLOCKED — no credentials and no gh CLI"
elif ! gh auth status >/dev/null 2>&1; then
  echo "github: NOT_SIGNED_IN"
elif gh repo view "$REPO" --json viewerPermission >/dev/null 2>&1; then
  echo "github: GH_ONLY — gh can see the repo but git has no credentials"
else
  echo "github: NO_ACCESS — signed in as $(gh api user --jq .login 2>/dev/null), not a collaborator"
fi
```

| State                     | What it means                                                         | Fix                                                                             |
| ------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `OK (https)` / `OK (ssh)` | Nothing to do. Carry on to Phase 1.                                   | —                                                                               |
| `NOT_SIGNED_IN`           | `gh` is installed, nobody is logged in.                               | **Sign-in flow** below.                                                         |
| `GH_ONLY`                 | `gh` is authenticated, but plain `git` isn't using those credentials. | `gh auth setup-git` — one command, no prompts. Then re-run the preflight.       |
| `NO_ACCESS`               | They're signed in as someone without access to this repo.             | **Access flow** below. Do not retry; nothing on their machine will change this. |
| `BLOCKED`                 | No credentials and no `gh` to set them up with.                       | **Install `gh`** below, then the sign-in flow.                                  |

Say one line to them, not the state name: _"I need to connect to GitHub to download your
starter project — one minute, once."_

---

## Sign-in flow (`NOT_SIGNED_IN`)

`gh auth login` is interactive, so **you cannot run it for them.** Ask them to type it
into the chat box with a leading `!`, which runs it in this session so you see the output:

```
! gh auth login
```

Then tell them what to pick, in order. Give them the whole list up front — it's four
arrow-key answers and a code:

1. **GitHub.com**
2. **HTTPS**
3. **Authenticate Git with your GitHub credentials?** → **Yes**
   (this is the one that matters — it's what makes `git clone` work, not just `gh`)
4. **Login with a web browser**
5. It prints a one-time code like `ABCD-1234`. Press Enter, the browser opens, paste the
   code, click **Authorize**.

When it says `✓ Logged in as <name>`, re-run the preflight. Expect `OK (https)`.

If they picked **SSH** at step 2 and have no key, `gh` offers to generate and upload one —
that works too, and the preflight's second branch will catch it.

---

## Access flow (`NO_ACCESS`)

They have a GitHub account; it just isn't on this repo. GitHub reports a private repo you
can't see as **"not found"**, never "forbidden" — so neither `repository not found` nor
`Could not resolve to a Repository` means the template is missing. It means permission.

Two things have to happen, and only one of them is theirs:

1. **The repo owner invites them.** On <https://github.com/thomsonm685/MERN-TEMPLATE> →
   Settings → Collaborators → Add people. **Read access is enough** — the skill only
   clones. Equivalently:
   `gh api -X PUT repos/thomsonm685/MERN-TEMPLATE/collaborators/<their-username> -f permission=pull`
2. **They accept the invitation**, by email or at
   <https://github.com/thomsonm685/MERN-TEMPLATE/invitations>.

Until both are done, stop. Say it plainly and stop:

```
I need permission to download the starter project. Michael has to add
your GitHub account to it — send him your GitHub username and I'll pick
this straight back up when it's done. Nothing you've told me is lost.
```

Do not interview someone you cannot build for. An interview followed by "actually I can't
set this up" is worse than the wait.

**Wrong account** is the common version of this. If `gh api user --jq .login` shows a
personal account and the invite went to their work one (or vice versa):
`gh auth switch` moves between accounts already logged in, and `gh auth login` adds
another. Check who's active before asking anyone for an invite.

---

## Installing `gh` (`BLOCKED`)

| Platform                                    | Say this                                                                                       |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| macOS, Homebrew present (`command -v brew`) | You run it: `brew install gh`                                                                  |
| macOS, no Homebrew                          | Send them to <https://cli.github.com> → the `.pkg` installer. No Homebrew needed.              |
| Windows                                     | `winget install --id GitHub.cli` in a terminal, or the installer from <https://cli.github.com> |
| Linux                                       | <https://cli.github.com> → the instructions for their package manager                          |

After installing, a **new terminal session** may be needed before `gh` is on `PATH` — the
same caveat as a fresh Node install. If `command -v gh` still fails right after a
successful install, that's why.

There is a no-`gh` path if they'd rather not install it: an SSH key added to their GitHub
account, or a personal access token with `repo` scope used as the HTTPS password. Both are
more steps and more ways to go wrong for a non-technical person. Offer `gh` first; only
reach for these if they refuse it or their machine is locked down.

---

## Cloning once access is confirmed

The setup script in Phase 2 tries HTTPS, then SSH, then `gh repo clone`, so it works with
whichever credential the machine actually has. `gh repo clone` is the useful fallback: it
uses `gh`'s own token and therefore works even in the `GH_ONLY` state.

```bash
clone_template() {   # $1 = target dir
  GIT_TERMINAL_PROMPT=0 git clone --depth 1 "https://github.com/$REPO.git" "$1" && return 0
  echo "  (https clone failed, trying ssh)"
  GIT_SSH_COMMAND="ssh -o BatchMode=yes" git clone --depth 1 "git@github.com:$REPO.git" "$1" && return 0
  echo "  (ssh clone failed, trying gh)"
  command -v gh >/dev/null 2>&1 && gh repo clone "$REPO" "$1" -- --depth 1 && return 0
  echo "APP_BUILDER_CLONE_FAILED"
  return 1
}
```

Grep the background log for `APP_BUILDER_CLONE_FAILED` as well as
`APP_BUILDER_SETUP_COMPLETE`. A clone that failed after the preflight passed is a network
problem or a revoked invitation, not a setup bug — re-run the preflight to find out which,
and say which one it was.

---

## Installing the plugin itself also needs this

Worth knowing, because it's the step _before_ this skill exists on their machine, and it
fails the same way:

- `/plugin marketplace add odyssey-core/grimoire` and
  `/plugin marketplace add thomsonm685/MERN-TEMPLATE` both clone a private repo through
  **git**, not through `gh`. So they need the credential helper configured —
  `gh auth login` answering **Yes** to the Git question, or `gh auth setup-git`
  afterwards. `gh auth status` alone being green is not enough.
- If someone reports "the marketplace add didn't work" or "the plugin list is empty",
  check `git ls-remote` against that marketplace repo before anything else.

### Installing from Grimoire needs access to _two_ private repos

Grimoire doesn't hold a copy of this plugin. Its `marketplace.json` points at this repo
with a `git-subdir` source:

```jsonc
{
  "name": "app-builder",
  "source": {
    "source": "git-subdir",
    "url": "https://github.com/thomsonm685/MERN-TEMPLATE",
    "path": "plugins/app-builder",
  },
}
```

So `/plugin install app-builder@grimoire` clones **MERN-TEMPLATE**, not Grimoire. Being a
Grimoire collaborator is not enough — the same account needs access to this repo too. The
`code-report` plugin is sourced the same way and fails the same way.

This is the one link in the chain with no error message worth reading: a `git-subdir`
install against a repo the installer can't see does not resolve, and the plugin simply
never appears in their list. If someone says "I installed it but there's no `new-app`
skill", that is this, and `git ls-remote` against **this** repo is the test.

The version in Grimoire's catalog entry is only what the listing displays. The plugin's
real version is `plugins/app-builder/.claude-plugin/plugin.json` in this repo, and
`/plugin marketplace update` is what pulls a new one — so a catalog entry showing an older
version does not mean teammates are stuck on it.
