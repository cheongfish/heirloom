# Security model and limits

The development agent has shell and file write access. Heirloom therefore does not try to make forged approvals impossible. It aims to make them **detectable and auditable**.

## Judgment signatures

- The dashboard signs each judgment with a per-user ed25519 key.
- The signature covers:
  - the judged source state, head commit, material hashes, draft digest and probe run hash (when the draft cites probes),
  - per explanation step and per unexplained change: a fingerprint of what was shown (the step's words and the code at its locations), the verdict, the note and spec choices, and for a step asked in 줄 짚기 the line picked and whether it was right,
  - the decision records kept or removed, the spec lifetime and the confirmed discussions,
  - the judgment time and the approver (key fingerprint and git user).
- The signature is verified before records are written, the PR paragraph is built or the commit status is posted. In these cases the handoff is treated as not judged, and nothing is written:
  - the signature is missing or wrong,
  - the draft changed after the judgment.
- In 줄 짚기 the server holds back the step's locations, code, body and evidence until the line is picked, decides whether the pick is right itself, and records it once. The page never has the answer before the pick. This keeps the check honest for the person, not against someone who can read `~/.heirloom`.
- The code excerpts the person reads are cut by Heirloom from the files and the diff when the draft is submitted, never copied from the draft, and the judgment is refused if the source changed since.
- The private key is kept in the first available of:
  1. the macOS keychain,
  2. Linux `secret-tool` (when a D-Bus session is available),
  3. `~/.heirloom/keys/private.key` (mode 0600).

  If a keychain fails to keep the key, it goes to the file instead, and the dashboard server writes a `warning:` line to `~/.heirloom/server/server.log`. The key reaches the macOS keychain on `security`'s standard input, never on its command line.
- Old public keys stay in `keys/public/` when the key changes, so past approvals can still be verified.

## Dashboard server

- Binds to `127.0.0.1` only. Other computers cannot connect.
- Rejects requests whose `Host` or `Origin` is not the dashboard address. It sends no CORS headers and rejects cross-site requests (`Sec-Fetch-Site: cross-site`).
- Requests that change state (probe permit, judge, discard) need a session token. The server creates the token in memory at start and never writes it to disk.
- The page uses a strict Content Security Policy that blocks inline scripts.

## Probe runs

A probe run executes the commands of the agent's probes file, the test command and the setup commands, once on the base and once on the head of the change.

- Before anything runs, the dashboard shows every command in full and you allow or deny them (탐침 실행 허락). Your answer is signed with your key and kept in `~/.heirloom/tasks/<taskId>/probe-permits/`; an unsigned or altered file allows nothing.
- An allowance covers the exact commands (argument lists) in it, each in its role (setup, probe, tests). The same command in the same role later runs in the same repository without asking again; any new or changed command asks again. A denial holds in its task for the same set of commands, whatever the probe ids or order, even if another task allowed them.
- An allowance does not cover the repository code a command runs. A test command allowed once runs whatever the tests are at that time, including tests the agent changed later.
- They run without a shell, in temporary worktrees outside the repository (removed afterwards), with your user's permissions. The network is not limited.
- The commands are recorded with their outputs in `~/.heirloom/tasks/<taskId>/probes/`, so you can see what ran.
- A probe that runs too long is killed with its process group (`timeoutSeconds`, default 30).

## Known limits

A program running as the same OS user, such as the development agent itself, can bypass this:

- **Reading the key file.** When the private key is kept in a file, a program running as the same user can read it and forge approvals. A keychain reduces this risk but does not remove it.
- **Judging through the dashboard.** A program running as the same user can load the dashboard page, take the session token, and call the judgment and probe permit API.
- **Running commands directly.** The probe permit governs what Heirloom runs. The agent can still run commands itself with whatever permissions its host gives it.
- **Writing a misleading explanation.** Heirloom checks that every location exists and shows the real code, but not that the agent's sentences are true. Unexplained changes are listed so that nothing changes silently; reading the code next to each step is still the person's job.

These limits concern deliberate bypasses. For detection, Heirloom keeps:

- **An audit log.** For every judgment request, the dashboard server logs the `User-Agent` and `Sec-Fetch-*` headers to `~/.heirloom/server/server.log`. This helps spot requests that did not come from a browser. Headers can be forged, though, so the log alone is not proof.
- **Key fingerprints.** Judgment records and the repository's decision records include the signing key fingerprint. Review the `.heirloom/` changes as part of the PR.
- **Commit status.** `heirloom/understood` is posted with your `gh` or `glab` login. Anyone with write access to the repository can post a status of the same name; a status is a signal on the PR, not proof of a judgment.

## Recommendations

- Use a keychain where one is available. This is the default.
- Do not instruct the agent to read or write `~/.heirloom/` directly.
- If the agent reports something as judged that you did not judge, check `server.log` and the judgment record times.
