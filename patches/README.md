# FileBrowser Quantum patches

The runtime keeps Quantum's published image, UI and entrypoint. `filebrowser.Dockerfile` rebuilds only the backend from the pinned `upstream-project` submodule.

- `protect-volume-roots.patch`: Copy and move must not replace an entry on a read-only mount. WebDAV must reject a move across mounts before it removes an existing destination. Retire this patch when Quantum enforces both guarantees without it.
