# Receipt: P-014 Know the reviewer from GitHub

Status: **applied** · submitted by Iury · baseline `sha256:819aca0949fd7cee7e4b194ef3de30263dac78c5afc5a3829d3e1e167d62a8fe` · approval `sha256:684c25da24ce44e8b3fdfa2a6d6572adcc413fc06f7cd1276f9dd131243513a5`

The reviewer is the GitHub CLI's signed-in account (login and avatar), else git's user.name; the review app's header shows only the avatar and name, not interactive; agents are still refused.

## Use cases

### ➕ UC-085 Identify the reviewer (add)

- After: The reviewer whose name records each approval, amendment, rejection and answer is the GitHub account signed in to the GitHub CLI on this machine (the active github.com account in `gh auth status`): its login is the name and its GitHub avatar the picture. Without a signed-in GitHub CLI account, the reviewer is git's user.name, with the name's initials as the picture. LASTRO_REVIEWER, when set, overrides both, only for tests and CI, with initials as the picture. When none gives a name, the review app's header says no reviewer was found and how to sign in (`gh auth login`), and review actions are refused. Lastro never shows or records an email address or a token. A review action under an agent's name (claude, codex, agent, assistant, ai, bot) is refused whatever source gave it. The review app's header shows only the reviewer's avatar and name, with no "Reviewing as" and no source, and is not interactive: the reviewer cannot change who is reviewing from the page, and every action is recorded as the reviewer the server found. `lastro ui` and the plugin's hooks start the app with that reviewer, and the plugin's review names it in one line; `lastro whoami` prints the reviewer, its avatar and its source as JSON; `lastro review --as <name>` keeps using the given name. The TypeScript, Go and .NET CLIs find the reviewer the same way.
- **P-014.I-01** `approved` The reviewer is the GitHub account signed in to the GitHub CLI on this machine; without one, git's user.name; LASTRO_REVIEWER, when set, overrides both, only for tests and CI.
- **P-014.I-02** `approved` Lastro reads the active github.com account from `gh auth status`: its login is the reviewer's name and its avatar is the account's picture on GitHub.
- **P-014.I-03** `approved` When the GitHub CLI has no signed-in account, git's user.name is the reviewer's name and the picture is the name's initials.
- **P-014.I-04** `approved` When neither the GitHub CLI nor git gives a name, the header says no reviewer was found and how to sign in (`gh auth login`), and review actions are refused until then.
- **P-014.I-05** `approved` Lastro never shows or records an email address or a token of the reviewer's accounts.
- **P-014.I-06** `approved` The agent never reviews: a review action under an agent's name (claude, codex, agent, assistant, ai, bot) is refused, whatever source gave the name.
- **P-014.I-07** `approved` The review app's header shows only the reviewer's avatar and name, with no "Reviewing as" and no source; it is not interactive, so the reviewer cannot change who is reviewing from the page, and every action is recorded as the reviewer the server found.
- **P-014.I-08** `approved` `lastro ui` and the plugin's hooks start the review app with the reviewer found this way, and the plugin's review says in one line who will be recorded as the reviewer.
- **P-014.I-09** `approved` `lastro whoami` prints the reviewer Lastro would use, its avatar and where it came from as JSON; `lastro review --as <name>` keeps taking the name it is given; the Go and .NET CLIs find the reviewer the same way.
- Gains: P-014.PF-01, P-014.PF-02, P-014.PF-03, P-014.PF-04, P-014.PF-05, P-014.PF-06, P-014.PF-07, P-014.PF-08, P-014.PF-09, P-014.PF-10, P-014.PF-11, P-014.PF-12, P-014.PF-13, P-014.PF-14

## Proofs

- **P-014.PF-01** ✅ proved — Set to a name, LASTRO_REVIEWER is the reviewer, with initials as the picture, whatever the GitHub CLI and git say. (P-014.I-01, reviewer_order/reviewer_order)

  ```
  proof P-014.PF-01 on reviewer_order
  when
    input.env = "Ana" or input.env = "claude"
  ensures
    (input.env = "Ana" implies output.reviewer = "Ana" and output.avatar = "initials" and output.source = "env")
    and (input.env = "claude" implies output.reviewer = "claude" and output.avatar = "initials" and output.source = "env")
  ```

- **P-014.PF-02** ✅ proved — Without LASTRO_REVIEWER (unset or empty), the reviewer is the GitHub CLI's login with its GitHub avatar; without a login, git's user.name with initials; with neither, no reviewer. (P-014.I-01, reviewer_order/reviewer_order)

  ```
  proof P-014.PF-02 on reviewer_order
  when
    input.env = "unset" or input.env = "empty"
  ensures
    (input.gh = "iurykrieger" implies output.reviewer = "iurykrieger" and output.avatar = "github" and output.source = "github")
    and (input.gh = "none" and input.git = "Iury K" implies output.reviewer = "Iury K" and output.avatar = "initials" and output.source = "git")
    and (input.gh = "none" and input.git = "claude" implies output.reviewer = "claude" and output.avatar = "initials" and output.source = "git")
    and (input.gh = "none" and (input.git = "none" or input.git = "email") implies output.reviewer = "(none)" and output.avatar = "initials" and output.source = "none")
  ```

- **P-014.PF-03** ✅ proved — Lastro reads the login of the active github.com account from `gh auth status --json hosts`, or from the text of older GitHub CLIs, also when the token fails to validate; signed out, there is none; it never asks gh for a token. (P-014.I-02, gh_account/gh_account)

  ```
  proof P-014.PF-03 on gh_account
  ensures
    not output.askedToken
    and (input.gh = "signed-out" implies output.login = "(none)")
    and (not input.gh = "signed-out" implies output.login = "iurykrieger")
  ```

- **P-014.PF-04** ✅ proved — On a machine signed in to the GitHub CLI, the review server gives the page the login and the address of its avatar on GitHub. (P-014.I-02, reviewer_snapshot/reviewer_snapshot)

  ```
  proof P-014.PF-04 on reviewer_snapshot
  when
    input.machine = "github"
  ensures
    output.reviewer = "iurykrieger"
    and output.avatar = "github"
    and output.source = "github"
  ```

- **P-014.PF-05** ✅ proved — On a machine where the GitHub CLI is signed out, the reviewer is git's user.name and the picture is drawn from its initials (no avatar address). (P-014.I-03, reviewer_snapshot/reviewer_snapshot)

  ```
  proof P-014.PF-05 on reviewer_snapshot
  when
    input.machine = "git"
  ensures
    output.reviewer = "Iury K"
    and output.avatar = "initials"
    and output.source = "git"
  ```

- **P-014.PF-06** ✅ proved — When neither the GitHub CLI nor git gives a name (git's user.name an email or empty), the server has no reviewer and refuses every review action with 400, saying to run `gh auth login`. (P-014.I-04, reviewer_action/reviewer_action)

  ```
  proof P-014.PF-06 on reviewer_action
  when
    input.machine = "none" or input.machine = "email"
  ensures
    output.status = 400
    and output.recordedAs = "(refused)"
    and output.saysSignIn
  ```

- **P-014.PF-07** ✅ proved — The review app's Playwright tests check that, on a machine with no reviewer, the header says to run `gh auth login`, Approve is disabled and the server refuses an action. (P-014.I-04, reviewer_header_tests/reviewer_header_tests)

  ```
  proof P-014.PF-07 on reviewer_header_tests
  when
    input.test = "no-reviewer"
  ensures
    output.present
  ```

- **P-014.PF-08** ✅ proved — Whatever LASTRO_REVIEWER, the GitHub CLI and git say, the reviewer found carries no email address and no token. (P-014.I-05, reviewer_order/reviewer_order)

  ```
  proof P-014.PF-08 on reviewer_order
  ensures
    not output.leaked
  ```

- **P-014.PF-09** ✅ proved — On every machine, the review server's snapshot carries the reviewer, its avatar and its source and nothing else about the reviewer, with no email address or token. (P-014.I-05, reviewer_snapshot/reviewer_snapshot)

  ```
  proof P-014.PF-09 on reviewer_snapshot
  ensures
    output.exposes
    and not output.leaked
  ```

- **P-014.PF-10** ✅ proved — When the reviewer found is an agent's name (here from git's user.name), every review action is refused with 403, whatever the page sends. (P-014.I-06, reviewer_action/reviewer_action)

  ```
  proof P-014.PF-10 on reviewer_action
  when
    input.machine = "agent"
  ensures
    output.status = 403
    and output.recordedAs = "(refused)"
  ```

- **P-014.PF-11** ✅ proved — With a reviewer found, a review action through the server's route is recorded under that reviewer, whatever name the page sends (none, another person's, an agent's). (P-014.I-07, reviewer_action/reviewer_action)

  ```
  proof P-014.PF-11 on reviewer_action
  when
    input.machine = "env" or input.machine = "github" or input.machine = "git"
  ensures
    output.status = 200
    and (input.machine = "env" implies output.recordedAs = "Ana")
    and (input.machine = "github" implies output.recordedAs = "iurykrieger")
    and (input.machine = "git" implies output.recordedAs = "Iury K")
  ```

- **P-014.PF-12** ✅ proved — The review app's Playwright tests check the header shows only the avatar and login (no "Reviewing as", no source, no control), git's name with initials and no email, and that an action is recorded as the server's reviewer whatever the page sends. (P-014.I-07, reviewer_header_tests/reviewer_header_tests)

  ```
  proof P-014.PF-12 on reviewer_header_tests
  when
    input.test = "github-header" or input.test = "git-initials" or input.test = "server-records"
  ensures
    output.present
  ```

- **P-014.PF-13** ✅ proved — Through the real `lastro whoami`, the plugin says in one line who will be recorded and where the name came from, or, with none, how to sign in; with no email or token. (P-014.I-08, plugin_reviewer_line/plugin_reviewer_line)

  ```
  proof P-014.PF-13 on plugin_reviewer_line
  ensures
    output.oneLine
    and not output.leaked
    and (not input.source = "none" implies output.namesReviewer and output.namesSource)
    and (input.source = "none" implies output.saysSignIn)
  ```

- **P-014.PF-14** ✅ proved — Each CLI's `whoami` prints exactly { reviewer, avatar, source }, the same as the SDK's findReviewer on that machine, for every source, with no email or token. (P-014.I-09, whoami_parity/whoami_parity)

  ```
  proof P-014.PF-14 on whoami_parity
  ensures
    output.json
    and output.same
    and not output.leaked
  ```


## Regression

227 use-case proof(s) ran; 0 failed. Engines agree: yes.

- Unproved use cases (no proofs yet): UC-033, UC-038

## Formal coverage

9 intent(s) proved formally, 0 evidenced, 0 beyond proof.

## Snapshots

- after examples `docs/P-014/UC-085/I-01/after/examples-gh_account.json` sha256:5586a66786c6ab2b357965c4817c9b8db46cf3e64c98ca25956cc2bb12727a1c
- after examples `docs/P-014/UC-085/I-01/after/examples-plugin_reviewer_line.json` sha256:bdc86442edfa244c30383ef45a9c027fe305413ae385df9cbea2cf3ffa169682
- after examples `docs/P-014/UC-085/I-01/after/examples-reviewer_action.json` sha256:cef67f3d46967da5536a74895b27ae082a68923fbbc37f541b7e636717285be1
- after examples `docs/P-014/UC-085/I-01/after/examples-reviewer_header_tests.json` sha256:077bc268df933b42daa5772414c37ee11770ee4cef95f9363a6e5804dd6ff2b2
- after examples `docs/P-014/UC-085/I-01/after/examples-reviewer_order.json` sha256:ccb51bcd47e36786840f3ff25568e3dbf13201e535494a3804356ec15d5007fb
- after examples `docs/P-014/UC-085/I-01/after/examples-reviewer_snapshot.json` sha256:ac9c2a3dc7594c3092d26279068ef34fc167491f9cc1dbf4b077a6b03371cced
- after examples `docs/P-014/UC-085/I-01/after/examples-whoami_parity.json` sha256:0781b4d51ac3e0209a90e44d72eac9ec630be227c767070f7185b68b5dabbe10
- after contract `docs/P-014/UC-085/I-01/after/model-gh_account.json` sha256:5c129b1c3e383da24764ae8cb9e37a9c8589cb0ba8280a6595005856108606c7
- after contract `docs/P-014/UC-085/I-01/after/model-plugin_reviewer_line.json` sha256:3f5f783b96f22eeb535f326779ed59cdcc45a17aa03e740f0153f4810da284c8
- after contract `docs/P-014/UC-085/I-01/after/model-reviewer_action.json` sha256:a58701d7b1a342e35e22eb6d984793c9aa65c465393fd45999644be33ad29b5f
- after contract `docs/P-014/UC-085/I-01/after/model-reviewer_header_tests.json` sha256:6f7dd6ea980e52cc400c502f29aaf53d6c84c9385cc220011289525bc77ce141
- after contract `docs/P-014/UC-085/I-01/after/model-reviewer_order.json` sha256:8dfaec5d6b1b518db658a3e65deb3868a5a37fdf275d2d028ab2669e6efc088a
- after contract `docs/P-014/UC-085/I-01/after/model-reviewer_snapshot.json` sha256:0e1b92ce07eb1eef480c1544580d80b550d90b1fd3ac0526cff1ada90b485f0e
- after contract `docs/P-014/UC-085/I-01/after/model-whoami_parity.json` sha256:b7290e17be5b29f56ace0119699d1a8f26f1e510d0442c94b38a23d1f670c17c
- after examples `docs/P-014/UC-085/I-02/after/examples-gh_account.json` sha256:5586a66786c6ab2b357965c4817c9b8db46cf3e64c98ca25956cc2bb12727a1c
- after examples `docs/P-014/UC-085/I-02/after/examples-plugin_reviewer_line.json` sha256:bdc86442edfa244c30383ef45a9c027fe305413ae385df9cbea2cf3ffa169682
- after examples `docs/P-014/UC-085/I-02/after/examples-reviewer_action.json` sha256:cef67f3d46967da5536a74895b27ae082a68923fbbc37f541b7e636717285be1
- after examples `docs/P-014/UC-085/I-02/after/examples-reviewer_header_tests.json` sha256:077bc268df933b42daa5772414c37ee11770ee4cef95f9363a6e5804dd6ff2b2
- after examples `docs/P-014/UC-085/I-02/after/examples-reviewer_order.json` sha256:ccb51bcd47e36786840f3ff25568e3dbf13201e535494a3804356ec15d5007fb
- after examples `docs/P-014/UC-085/I-02/after/examples-reviewer_snapshot.json` sha256:ac9c2a3dc7594c3092d26279068ef34fc167491f9cc1dbf4b077a6b03371cced
- after examples `docs/P-014/UC-085/I-02/after/examples-whoami_parity.json` sha256:0781b4d51ac3e0209a90e44d72eac9ec630be227c767070f7185b68b5dabbe10
- after contract `docs/P-014/UC-085/I-02/after/model-gh_account.json` sha256:5c129b1c3e383da24764ae8cb9e37a9c8589cb0ba8280a6595005856108606c7
- after contract `docs/P-014/UC-085/I-02/after/model-plugin_reviewer_line.json` sha256:3f5f783b96f22eeb535f326779ed59cdcc45a17aa03e740f0153f4810da284c8
- after contract `docs/P-014/UC-085/I-02/after/model-reviewer_action.json` sha256:a58701d7b1a342e35e22eb6d984793c9aa65c465393fd45999644be33ad29b5f
- after contract `docs/P-014/UC-085/I-02/after/model-reviewer_header_tests.json` sha256:6f7dd6ea980e52cc400c502f29aaf53d6c84c9385cc220011289525bc77ce141
- after contract `docs/P-014/UC-085/I-02/after/model-reviewer_order.json` sha256:8dfaec5d6b1b518db658a3e65deb3868a5a37fdf275d2d028ab2669e6efc088a
- after contract `docs/P-014/UC-085/I-02/after/model-reviewer_snapshot.json` sha256:0e1b92ce07eb1eef480c1544580d80b550d90b1fd3ac0526cff1ada90b485f0e
- after contract `docs/P-014/UC-085/I-02/after/model-whoami_parity.json` sha256:b7290e17be5b29f56ace0119699d1a8f26f1e510d0442c94b38a23d1f670c17c
- after examples `docs/P-014/UC-085/I-03/after/examples-gh_account.json` sha256:5586a66786c6ab2b357965c4817c9b8db46cf3e64c98ca25956cc2bb12727a1c
- after examples `docs/P-014/UC-085/I-03/after/examples-plugin_reviewer_line.json` sha256:bdc86442edfa244c30383ef45a9c027fe305413ae385df9cbea2cf3ffa169682
- after examples `docs/P-014/UC-085/I-03/after/examples-reviewer_action.json` sha256:cef67f3d46967da5536a74895b27ae082a68923fbbc37f541b7e636717285be1
- after examples `docs/P-014/UC-085/I-03/after/examples-reviewer_header_tests.json` sha256:077bc268df933b42daa5772414c37ee11770ee4cef95f9363a6e5804dd6ff2b2
- after examples `docs/P-014/UC-085/I-03/after/examples-reviewer_order.json` sha256:ccb51bcd47e36786840f3ff25568e3dbf13201e535494a3804356ec15d5007fb
- after examples `docs/P-014/UC-085/I-03/after/examples-reviewer_snapshot.json` sha256:ac9c2a3dc7594c3092d26279068ef34fc167491f9cc1dbf4b077a6b03371cced
- after examples `docs/P-014/UC-085/I-03/after/examples-whoami_parity.json` sha256:0781b4d51ac3e0209a90e44d72eac9ec630be227c767070f7185b68b5dabbe10
- after contract `docs/P-014/UC-085/I-03/after/model-gh_account.json` sha256:5c129b1c3e383da24764ae8cb9e37a9c8589cb0ba8280a6595005856108606c7
- after contract `docs/P-014/UC-085/I-03/after/model-plugin_reviewer_line.json` sha256:3f5f783b96f22eeb535f326779ed59cdcc45a17aa03e740f0153f4810da284c8
- after contract `docs/P-014/UC-085/I-03/after/model-reviewer_action.json` sha256:a58701d7b1a342e35e22eb6d984793c9aa65c465393fd45999644be33ad29b5f
- after contract `docs/P-014/UC-085/I-03/after/model-reviewer_header_tests.json` sha256:6f7dd6ea980e52cc400c502f29aaf53d6c84c9385cc220011289525bc77ce141
- after contract `docs/P-014/UC-085/I-03/after/model-reviewer_order.json` sha256:8dfaec5d6b1b518db658a3e65deb3868a5a37fdf275d2d028ab2669e6efc088a
- after contract `docs/P-014/UC-085/I-03/after/model-reviewer_snapshot.json` sha256:0e1b92ce07eb1eef480c1544580d80b550d90b1fd3ac0526cff1ada90b485f0e
- after contract `docs/P-014/UC-085/I-03/after/model-whoami_parity.json` sha256:b7290e17be5b29f56ace0119699d1a8f26f1e510d0442c94b38a23d1f670c17c
- after examples `docs/P-014/UC-085/I-04/after/examples-gh_account.json` sha256:5586a66786c6ab2b357965c4817c9b8db46cf3e64c98ca25956cc2bb12727a1c
- after examples `docs/P-014/UC-085/I-04/after/examples-plugin_reviewer_line.json` sha256:bdc86442edfa244c30383ef45a9c027fe305413ae385df9cbea2cf3ffa169682
- after examples `docs/P-014/UC-085/I-04/after/examples-reviewer_action.json` sha256:cef67f3d46967da5536a74895b27ae082a68923fbbc37f541b7e636717285be1
- after examples `docs/P-014/UC-085/I-04/after/examples-reviewer_header_tests.json` sha256:077bc268df933b42daa5772414c37ee11770ee4cef95f9363a6e5804dd6ff2b2
- after examples `docs/P-014/UC-085/I-04/after/examples-reviewer_order.json` sha256:ccb51bcd47e36786840f3ff25568e3dbf13201e535494a3804356ec15d5007fb
- after examples `docs/P-014/UC-085/I-04/after/examples-reviewer_snapshot.json` sha256:ac9c2a3dc7594c3092d26279068ef34fc167491f9cc1dbf4b077a6b03371cced
- after examples `docs/P-014/UC-085/I-04/after/examples-whoami_parity.json` sha256:0781b4d51ac3e0209a90e44d72eac9ec630be227c767070f7185b68b5dabbe10
- after contract `docs/P-014/UC-085/I-04/after/model-gh_account.json` sha256:5c129b1c3e383da24764ae8cb9e37a9c8589cb0ba8280a6595005856108606c7
- after contract `docs/P-014/UC-085/I-04/after/model-plugin_reviewer_line.json` sha256:3f5f783b96f22eeb535f326779ed59cdcc45a17aa03e740f0153f4810da284c8
- after contract `docs/P-014/UC-085/I-04/after/model-reviewer_action.json` sha256:a58701d7b1a342e35e22eb6d984793c9aa65c465393fd45999644be33ad29b5f
- after contract `docs/P-014/UC-085/I-04/after/model-reviewer_header_tests.json` sha256:6f7dd6ea980e52cc400c502f29aaf53d6c84c9385cc220011289525bc77ce141
- after contract `docs/P-014/UC-085/I-04/after/model-reviewer_order.json` sha256:8dfaec5d6b1b518db658a3e65deb3868a5a37fdf275d2d028ab2669e6efc088a
- after contract `docs/P-014/UC-085/I-04/after/model-reviewer_snapshot.json` sha256:0e1b92ce07eb1eef480c1544580d80b550d90b1fd3ac0526cff1ada90b485f0e
- after contract `docs/P-014/UC-085/I-04/after/model-whoami_parity.json` sha256:b7290e17be5b29f56ace0119699d1a8f26f1e510d0442c94b38a23d1f670c17c
- after examples `docs/P-014/UC-085/I-05/after/examples-gh_account.json` sha256:5586a66786c6ab2b357965c4817c9b8db46cf3e64c98ca25956cc2bb12727a1c
- after examples `docs/P-014/UC-085/I-05/after/examples-plugin_reviewer_line.json` sha256:bdc86442edfa244c30383ef45a9c027fe305413ae385df9cbea2cf3ffa169682
- after examples `docs/P-014/UC-085/I-05/after/examples-reviewer_action.json` sha256:cef67f3d46967da5536a74895b27ae082a68923fbbc37f541b7e636717285be1
- after examples `docs/P-014/UC-085/I-05/after/examples-reviewer_header_tests.json` sha256:077bc268df933b42daa5772414c37ee11770ee4cef95f9363a6e5804dd6ff2b2
- after examples `docs/P-014/UC-085/I-05/after/examples-reviewer_order.json` sha256:ccb51bcd47e36786840f3ff25568e3dbf13201e535494a3804356ec15d5007fb
- after examples `docs/P-014/UC-085/I-05/after/examples-reviewer_snapshot.json` sha256:ac9c2a3dc7594c3092d26279068ef34fc167491f9cc1dbf4b077a6b03371cced
- after examples `docs/P-014/UC-085/I-05/after/examples-whoami_parity.json` sha256:0781b4d51ac3e0209a90e44d72eac9ec630be227c767070f7185b68b5dabbe10
- after contract `docs/P-014/UC-085/I-05/after/model-gh_account.json` sha256:5c129b1c3e383da24764ae8cb9e37a9c8589cb0ba8280a6595005856108606c7
- after contract `docs/P-014/UC-085/I-05/after/model-plugin_reviewer_line.json` sha256:3f5f783b96f22eeb535f326779ed59cdcc45a17aa03e740f0153f4810da284c8
- after contract `docs/P-014/UC-085/I-05/after/model-reviewer_action.json` sha256:a58701d7b1a342e35e22eb6d984793c9aa65c465393fd45999644be33ad29b5f
- after contract `docs/P-014/UC-085/I-05/after/model-reviewer_header_tests.json` sha256:6f7dd6ea980e52cc400c502f29aaf53d6c84c9385cc220011289525bc77ce141
- after contract `docs/P-014/UC-085/I-05/after/model-reviewer_order.json` sha256:8dfaec5d6b1b518db658a3e65deb3868a5a37fdf275d2d028ab2669e6efc088a
- after contract `docs/P-014/UC-085/I-05/after/model-reviewer_snapshot.json` sha256:0e1b92ce07eb1eef480c1544580d80b550d90b1fd3ac0526cff1ada90b485f0e
- after contract `docs/P-014/UC-085/I-05/after/model-whoami_parity.json` sha256:b7290e17be5b29f56ace0119699d1a8f26f1e510d0442c94b38a23d1f670c17c
- after examples `docs/P-014/UC-085/I-06/after/examples-gh_account.json` sha256:5586a66786c6ab2b357965c4817c9b8db46cf3e64c98ca25956cc2bb12727a1c
- after examples `docs/P-014/UC-085/I-06/after/examples-plugin_reviewer_line.json` sha256:bdc86442edfa244c30383ef45a9c027fe305413ae385df9cbea2cf3ffa169682
- after examples `docs/P-014/UC-085/I-06/after/examples-reviewer_action.json` sha256:cef67f3d46967da5536a74895b27ae082a68923fbbc37f541b7e636717285be1
- after examples `docs/P-014/UC-085/I-06/after/examples-reviewer_header_tests.json` sha256:077bc268df933b42daa5772414c37ee11770ee4cef95f9363a6e5804dd6ff2b2
- after examples `docs/P-014/UC-085/I-06/after/examples-reviewer_order.json` sha256:ccb51bcd47e36786840f3ff25568e3dbf13201e535494a3804356ec15d5007fb
- after examples `docs/P-014/UC-085/I-06/after/examples-reviewer_snapshot.json` sha256:ac9c2a3dc7594c3092d26279068ef34fc167491f9cc1dbf4b077a6b03371cced
- after examples `docs/P-014/UC-085/I-06/after/examples-whoami_parity.json` sha256:0781b4d51ac3e0209a90e44d72eac9ec630be227c767070f7185b68b5dabbe10
- after contract `docs/P-014/UC-085/I-06/after/model-gh_account.json` sha256:5c129b1c3e383da24764ae8cb9e37a9c8589cb0ba8280a6595005856108606c7
- after contract `docs/P-014/UC-085/I-06/after/model-plugin_reviewer_line.json` sha256:3f5f783b96f22eeb535f326779ed59cdcc45a17aa03e740f0153f4810da284c8
- after contract `docs/P-014/UC-085/I-06/after/model-reviewer_action.json` sha256:a58701d7b1a342e35e22eb6d984793c9aa65c465393fd45999644be33ad29b5f
- after contract `docs/P-014/UC-085/I-06/after/model-reviewer_header_tests.json` sha256:6f7dd6ea980e52cc400c502f29aaf53d6c84c9385cc220011289525bc77ce141
- after contract `docs/P-014/UC-085/I-06/after/model-reviewer_order.json` sha256:8dfaec5d6b1b518db658a3e65deb3868a5a37fdf275d2d028ab2669e6efc088a
- after contract `docs/P-014/UC-085/I-06/after/model-reviewer_snapshot.json` sha256:0e1b92ce07eb1eef480c1544580d80b550d90b1fd3ac0526cff1ada90b485f0e
- after contract `docs/P-014/UC-085/I-06/after/model-whoami_parity.json` sha256:b7290e17be5b29f56ace0119699d1a8f26f1e510d0442c94b38a23d1f670c17c
- after examples `docs/P-014/UC-085/I-07/after/examples-gh_account.json` sha256:5586a66786c6ab2b357965c4817c9b8db46cf3e64c98ca25956cc2bb12727a1c
- after examples `docs/P-014/UC-085/I-07/after/examples-plugin_reviewer_line.json` sha256:bdc86442edfa244c30383ef45a9c027fe305413ae385df9cbea2cf3ffa169682
- after examples `docs/P-014/UC-085/I-07/after/examples-reviewer_action.json` sha256:cef67f3d46967da5536a74895b27ae082a68923fbbc37f541b7e636717285be1
- after examples `docs/P-014/UC-085/I-07/after/examples-reviewer_header_tests.json` sha256:077bc268df933b42daa5772414c37ee11770ee4cef95f9363a6e5804dd6ff2b2
- after examples `docs/P-014/UC-085/I-07/after/examples-reviewer_order.json` sha256:ccb51bcd47e36786840f3ff25568e3dbf13201e535494a3804356ec15d5007fb
- after examples `docs/P-014/UC-085/I-07/after/examples-reviewer_snapshot.json` sha256:ac9c2a3dc7594c3092d26279068ef34fc167491f9cc1dbf4b077a6b03371cced
- after examples `docs/P-014/UC-085/I-07/after/examples-whoami_parity.json` sha256:0781b4d51ac3e0209a90e44d72eac9ec630be227c767070f7185b68b5dabbe10
- after contract `docs/P-014/UC-085/I-07/after/model-gh_account.json` sha256:5c129b1c3e383da24764ae8cb9e37a9c8589cb0ba8280a6595005856108606c7
- after contract `docs/P-014/UC-085/I-07/after/model-plugin_reviewer_line.json` sha256:3f5f783b96f22eeb535f326779ed59cdcc45a17aa03e740f0153f4810da284c8
- after contract `docs/P-014/UC-085/I-07/after/model-reviewer_action.json` sha256:a58701d7b1a342e35e22eb6d984793c9aa65c465393fd45999644be33ad29b5f
- after contract `docs/P-014/UC-085/I-07/after/model-reviewer_header_tests.json` sha256:6f7dd6ea980e52cc400c502f29aaf53d6c84c9385cc220011289525bc77ce141
- after contract `docs/P-014/UC-085/I-07/after/model-reviewer_order.json` sha256:8dfaec5d6b1b518db658a3e65deb3868a5a37fdf275d2d028ab2669e6efc088a
- after contract `docs/P-014/UC-085/I-07/after/model-reviewer_snapshot.json` sha256:0e1b92ce07eb1eef480c1544580d80b550d90b1fd3ac0526cff1ada90b485f0e
- after contract `docs/P-014/UC-085/I-07/after/model-whoami_parity.json` sha256:b7290e17be5b29f56ace0119699d1a8f26f1e510d0442c94b38a23d1f670c17c
- after examples `docs/P-014/UC-085/I-08/after/examples-gh_account.json` sha256:5586a66786c6ab2b357965c4817c9b8db46cf3e64c98ca25956cc2bb12727a1c
- after examples `docs/P-014/UC-085/I-08/after/examples-plugin_reviewer_line.json` sha256:bdc86442edfa244c30383ef45a9c027fe305413ae385df9cbea2cf3ffa169682
- after examples `docs/P-014/UC-085/I-08/after/examples-reviewer_action.json` sha256:cef67f3d46967da5536a74895b27ae082a68923fbbc37f541b7e636717285be1
- after examples `docs/P-014/UC-085/I-08/after/examples-reviewer_header_tests.json` sha256:077bc268df933b42daa5772414c37ee11770ee4cef95f9363a6e5804dd6ff2b2
- after examples `docs/P-014/UC-085/I-08/after/examples-reviewer_order.json` sha256:ccb51bcd47e36786840f3ff25568e3dbf13201e535494a3804356ec15d5007fb
- after examples `docs/P-014/UC-085/I-08/after/examples-reviewer_snapshot.json` sha256:ac9c2a3dc7594c3092d26279068ef34fc167491f9cc1dbf4b077a6b03371cced
- after examples `docs/P-014/UC-085/I-08/after/examples-whoami_parity.json` sha256:0781b4d51ac3e0209a90e44d72eac9ec630be227c767070f7185b68b5dabbe10
- after contract `docs/P-014/UC-085/I-08/after/model-gh_account.json` sha256:5c129b1c3e383da24764ae8cb9e37a9c8589cb0ba8280a6595005856108606c7
- after contract `docs/P-014/UC-085/I-08/after/model-plugin_reviewer_line.json` sha256:3f5f783b96f22eeb535f326779ed59cdcc45a17aa03e740f0153f4810da284c8
- after contract `docs/P-014/UC-085/I-08/after/model-reviewer_action.json` sha256:a58701d7b1a342e35e22eb6d984793c9aa65c465393fd45999644be33ad29b5f
- after contract `docs/P-014/UC-085/I-08/after/model-reviewer_header_tests.json` sha256:6f7dd6ea980e52cc400c502f29aaf53d6c84c9385cc220011289525bc77ce141
- after contract `docs/P-014/UC-085/I-08/after/model-reviewer_order.json` sha256:8dfaec5d6b1b518db658a3e65deb3868a5a37fdf275d2d028ab2669e6efc088a
- after contract `docs/P-014/UC-085/I-08/after/model-reviewer_snapshot.json` sha256:0e1b92ce07eb1eef480c1544580d80b550d90b1fd3ac0526cff1ada90b485f0e
- after contract `docs/P-014/UC-085/I-08/after/model-whoami_parity.json` sha256:b7290e17be5b29f56ace0119699d1a8f26f1e510d0442c94b38a23d1f670c17c
- after examples `docs/P-014/UC-085/I-09/after/examples-gh_account.json` sha256:5586a66786c6ab2b357965c4817c9b8db46cf3e64c98ca25956cc2bb12727a1c
- after examples `docs/P-014/UC-085/I-09/after/examples-plugin_reviewer_line.json` sha256:bdc86442edfa244c30383ef45a9c027fe305413ae385df9cbea2cf3ffa169682
- after examples `docs/P-014/UC-085/I-09/after/examples-reviewer_action.json` sha256:cef67f3d46967da5536a74895b27ae082a68923fbbc37f541b7e636717285be1
- after examples `docs/P-014/UC-085/I-09/after/examples-reviewer_header_tests.json` sha256:077bc268df933b42daa5772414c37ee11770ee4cef95f9363a6e5804dd6ff2b2
- after examples `docs/P-014/UC-085/I-09/after/examples-reviewer_order.json` sha256:ccb51bcd47e36786840f3ff25568e3dbf13201e535494a3804356ec15d5007fb
- after examples `docs/P-014/UC-085/I-09/after/examples-reviewer_snapshot.json` sha256:ac9c2a3dc7594c3092d26279068ef34fc167491f9cc1dbf4b077a6b03371cced
- after examples `docs/P-014/UC-085/I-09/after/examples-whoami_parity.json` sha256:0781b4d51ac3e0209a90e44d72eac9ec630be227c767070f7185b68b5dabbe10
- after contract `docs/P-014/UC-085/I-09/after/model-gh_account.json` sha256:5c129b1c3e383da24764ae8cb9e37a9c8589cb0ba8280a6595005856108606c7
- after contract `docs/P-014/UC-085/I-09/after/model-plugin_reviewer_line.json` sha256:3f5f783b96f22eeb535f326779ed59cdcc45a17aa03e740f0153f4810da284c8
- after contract `docs/P-014/UC-085/I-09/after/model-reviewer_action.json` sha256:a58701d7b1a342e35e22eb6d984793c9aa65c465393fd45999644be33ad29b5f
- after contract `docs/P-014/UC-085/I-09/after/model-reviewer_header_tests.json` sha256:6f7dd6ea980e52cc400c502f29aaf53d6c84c9385cc220011289525bc77ce141
- after contract `docs/P-014/UC-085/I-09/after/model-reviewer_order.json` sha256:8dfaec5d6b1b518db658a3e65deb3868a5a37fdf275d2d028ab2669e6efc088a
- after contract `docs/P-014/UC-085/I-09/after/model-reviewer_snapshot.json` sha256:0e1b92ce07eb1eef480c1544580d80b550d90b1fd3ac0526cff1ada90b485f0e
- after contract `docs/P-014/UC-085/I-09/after/model-whoami_parity.json` sha256:b7290e17be5b29f56ace0119699d1a8f26f1e510d0442c94b38a23d1f670c17c

## Not promised

- Signing in to GitHub for the reviewer.
- Choosing another reviewer from the review app.
- Showing the avatar while the machine is offline (the initials stand in).
- Checking that the GitHub account belongs to the person at the keyboard.

