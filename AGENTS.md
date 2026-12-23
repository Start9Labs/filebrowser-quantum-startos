# AGENTS.md

This is a StartOS service-package repository — it builds a `.s9pk` for StartOS.

Develop it inside a StartOS packaging workspace created by `start-cli s9pk init-workspace`,
which provides the packaging guide and agent context one level up. If you're reading this in a
bare clone with no workspace, the full guide is at <https://docs.start9.com/packaging>.

## This repo

- **Never change the `id`, and never drop `data` or `main` from `volumes`.** This is the `#quantum` flavor of `filebrowser`, and sibling packages mount `data` by name and type-check it through `Manifest['volumes'][number]`. The `main` volume looks unused, but the switch migration reads a StartOS 0.3.5.1 File Browser's database and files from it.
- **Keep `main`'s `configYaml.read().const(effects)`.** Quantum reads its config only at startup, so that read is what makes Set Session Timeout take effect.
- **Keep `FILEBROWSER_CONFIG` and `FILEBROWSER_DATABASE_PATH` on the daemon, `uiPort` above 1024, and `server.cacheDir` absolute.** Each looks removable and each fails quietly or crash-loops: the image's own paths are unmounted, uid 1000 cannot bind below 1024, and a relative cache dir lands on ephemeral storage.
- **Never write `auth.adminPassword` into `config.yaml` or give the daemon `FILEBROWSER_ADMIN_PASSWORD`.** When set, Quantum resets that user's password on every start; Set Admin Password passes it to its one CLI run only.
- **Keep `/srv` the image's own directory, bound read-only onto itself before the volume mounts — never mount a volume _at_ `/srv`, and keep `chownCommand` on `/srv/Internal Volume`.** The read-only bind is what makes deleting a volume's folder fail with `EROFS` before Go's recursive delete enters it (recheck on a Quantum bump); a recursive `chown` from `/srv` would re-own the user's shared volumes.
- **Never change the source's `path` or the `Internal Volume` folder name, and keep the source's name, which the `webdav` interface's path carries.** Quantum keys scopes, shares and access rules by source path plus the path inside it; moving the path or the folder needs a database migration.
- **Check `ruleKey` when Quantum's Go version changes.** The wrapper's Node and Quantum must agree on which folder names share access rules.
- **Don't add a second source.** A source reaches an account only through `defaultEnabled`, which is every account or none, admins included; folders under the one source are what let ordinary scopes decide who sees a shared volume.
