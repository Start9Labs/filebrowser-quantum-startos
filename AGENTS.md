# AGENTS.md

This is a StartOS service-package repository — it builds a `.s9pk` for StartOS.

Develop it inside a StartOS packaging workspace created by `start-cli s9pk init-workspace`,
which provides the packaging guide and agent context one level up. If you're reading this in a
bare clone with no workspace, the full guide is at <https://docs.start9.com/packaging>.

**Start every task at the recipe index** — `../start-technologies/projects/start-sdk/docs/src/recipes.md`
(or <https://docs.start9.com/packaging/recipes.html>). It maps an intent ("prompt the user to create
admin credentials", "expose a web UI") to the constructs, the reference pages, and a named production
package to copy. Find the recipe before you read this package's neighbours: a package you reach by
grepping may be non-conformant, and the recipe outranks it.

Freshly scaffolded? Work the
[New Package Checklist](../start-technologies/projects/start-sdk/docs/src/new-package-checklist.md)
(or <https://docs.start9.com/packaging/new-package-checklist.html>) from top to bottom. It is a
guide page, not a file in this repo — read it, don't copy it in.

Keep `README.md` (technical reference for an AI support or administering agent) and
`instructions.md` (end-user docs) in sync with your changes. This file restates neither:
whoever changes the package has both, so it carries only what they don't — repo mechanics,
a change that looks right and is not, where the next thing gets added, a naming trap, a
build or test invocation particular to this repo.

**Fix a defect you spot rather than reporting it** — you have the package open and the
context to be sure. File **a GitHub issue on this repo** only when the call isn't yours to
make: you can't pin the cause down, two defensible fixes exist, or it's too large to ride on
the work in hand. An open issue is a report, not a queue — implement one when you're asked
to or when it's labelled `Approved`, then close it with `Closes #<n>`.

Don't record work in the repo instead: no `TODO.md`, no `NOTES.md`, no `PLAN.md`. What you
verified, tried, and decided belongs in the commit message and the PR body.

## This repo

- **Never change the `id`, and never drop `data` or `main` from `volumes`.** This is the `#quantum` flavor of `filebrowser`, and sibling packages mount `data` by name and type-check it through `Manifest['volumes'][number]`. The `main` volume looks unused, but the switch migration reads a StartOS 0.3.5.1 File Browser's database and files from it.
- **Keep `main`'s `configYaml.read().const(effects)`.** Quantum reads its config only at startup, so that read is what makes Set Session Timeout take effect.
- **Keep `FILEBROWSER_CONFIG` and `FILEBROWSER_DATABASE_PATH` on the daemon, `uiPort` above 1024, and `server.cacheDir` absolute.** Each looks removable and each fails quietly or crash-loops: the image's own paths are unmounted, uid 1000 cannot bind below 1024, and a relative cache dir lands on ephemeral storage.
- **Never write `auth.adminPassword` into `config.yaml` or give the daemon `FILEBROWSER_ADMIN_PASSWORD`.** When set, Quantum resets that user's password on every start; Set Admin Password passes it to its one CLI run only.
- **Keep `/srv` the image's own directory, bound read-only onto itself before the volume mounts — never mount a volume _at_ `/srv`, and keep `chownCommand` on `/srv/Internal Volume`.** The read-only bind is what makes deleting a volume's folder fail with `EROFS` before Go's recursive delete enters it (recheck on a Quantum bump); a recursive `chown` from `/srv` would re-own the user's shared volumes.
- **Never change the source's `path` or the `Internal Volume` folder name, and keep the source's name, which the `webdav` interface's path carries.** Quantum keys scopes, shares and access rules by source path plus the path inside it; moving the path or the folder needs a database migration.
- **Check `ruleKey` when Quantum's Go version changes.** The wrapper's Node and Quantum must agree on which folder names share access rules.
- **Don't add a second source.** A source reaches an account only through `defaultEnabled`, which is every account or none, admins included; folders under the one source are what let ordinary scopes decide who sees a shared volume.
