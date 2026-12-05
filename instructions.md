# FileBrowser Quantum

## Documentation

- [FileBrowser Quantum documentation](https://filebrowserquantum.com/) — the upstream manual.

## What you get on StartOS

This package tracks Quantum's stable release line. A `-stable` suffix in its displayed version identifies that line, not a beta release.

FileBrowser Quantum is the same web file manager as File Browser, picked up and maintained by a different developer after the original project stopped. Upload, organize, preview and share files from a browser.

Compared to File Browser you also get search that returns results as you type, previews for office documents, video and 3D models, access control down to individual folders, and the ability to mount your files as a network drive over WebDAV.

## Switching from File Browser

If you already run File Browser, this is the same marketplace listing — open it and switch the flavor. Your files, your user accounts and everyone's existing passwords come across; you sign in exactly as before and there is no admin password to set. The one exception is a File Browser whose admin password was never set: run **Set Admin Password** when StartOS asks, before the service starts.

**Read this before you switch.** Two things do not come across:

- **Folder restrictions on other people's accounts are lost.** If you gave someone an account that could only see one folder, after switching they will be able to see everything on the drive. Go through every account that isn't yours and set its folder again. If that isn't acceptable, don't switch until you've planned for it.
- **Share links you handed out stop working.** They will need to be created again.

Access rules also have to be recreated, and File Browser's shell commands are gone for good — the developer removed them on purpose.

**Take a StartOS backup before switching.** The switch is one-way — File Browser is no longer maintained, so StartOS will not let you go back to it. If you change your mind later, restoring that backup is the only way to run File Browser again. Your files themselves are not at risk either way; what the backup protects is your user accounts and settings.

## Getting set up

If you're **switching from File Browser**, there is nothing to do: start it and sign in with your existing credentials.

If this is a **fresh install**:

1. StartOS will show a task telling you to set an admin password — the service will not start until you do.
2. Run the **Set Admin Password** action. It shows you a username (`admin`) and a generated password once. **Copy them into your password manager now.**
3. Start FileBrowser Quantum and open the **Web UI**, then sign in.

## Using FileBrowser Quantum

### Web interface

Upload by dragging files onto the page. Click a file to preview it — images, video, audio, PDFs, office documents and 3D models all open in the browser.

The search box returns results as you type once the index has been built. On a large drive the first index takes a while; it runs in the background and search gets better as it goes.

Create accounts for other people from the settings menu, and give each one the folders they should see.

### Where your files are

The first thing you see is a short list of folders. **Internal Volume** holds the files FileBrowser Quantum keeps for you. Beside it is one folder for each shared volume you have given the service. You cannot create, rename or delete folders at this level. Open a folder to work inside it.

### Browsing shared volumes

1. In StartOS, open **System → Shared Volumes** and create a volume, or pick one you already have.
2. Give FileBrowser Quantum access to it, either there or on this service's **Shared Volumes** tab. **Read** lets people browse and download; **Read/write** also lets them upload, rename and delete.
3. FileBrowser Quantum restarts by itself, and the volume appears as a folder beside **Internal Volume**, under the volume's name. Names equal to **Internal Volume** or starting with `_` gain a leading `_` to keep the folders distinct. If the name contains `\`, is too long, or differs from **Internal Volume** only by case, look for a folder starting with `_shared-` and ending with the volume's ID in parentheses.

Things to know before you grant one:

- **Anyone who can see everything will see it.** Accounts see the whole top level unless you limited them. To keep someone out of your shared volumes, edit their account in the settings menu and set their folder to **Internal Volume**, or to a folder inside it, before you grant the volume.
- **Renaming a volume in StartOS renames its folder.** Share links and account folder limits that pointed into it stop working and need to be set again.
- **A folder name keeps its share links and folder limits.** If you later grant a different volume and its folder uses the same name without an ID, it takes over the share links, folder limits and access rules still set for that folder. Access rules also carry over if only the letter case differs. Remove them first if they should not apply to the new volume.
- **Two volumes whose names differ only in capital letters**, such as `Photos` and `photos`, are both hidden until you rename or remove one. The **Shared Volumes** health check names them.
- **Changing, renaming or removing access restarts the service**, which takes a few seconds.
- **If a volume is offline** — an unplugged drive, a network share that is down — FileBrowser Quantum keeps running without it and the **Shared Volumes** health check names what is missing.
- **A backup of FileBrowser Quantum does not include shared volumes.** Back the volume up on its own.

### Connecting as a network drive

In FileBrowser Quantum, go to **Settings → API Tokens** and create a token without customization. If you do not see **API Tokens**, ask your FileBrowser Quantum administrator to enable API access for your account.

Connect your WebDAV client to the **WebDAV** address from StartOS. Use the API token as the password, not your account password. If your client requires a username, enter your account name; Quantum checks only the token. See the [upstream WebDAV guide](https://filebrowserquantum.com/en/docs/features/webdav/) for client-specific help.

**Over WebDAV, copy files between Internal Volume and a shared volume, then delete the originals. Do not move them.** A move between two of these folders fails, and if it would replace an existing file, that file is deleted first. Moving within one folder, and moving in the web interface, work normally.

### Actions

**Set Admin Password** — generates a new random password for the `admin` account. Use it on a fresh install, or any time you want to rotate the credential. FileBrowser Quantum must be stopped to run it, to avoid racing the running server's cached account settings. Once an admin password exists, it asks you to confirm first, because the current password stops working and any two-factor login on the `admin` account is turned off.

**Set Session Timeout** — how many hours you stay signed in before your browser session ends and you have to log in again. Defaults to 12 hours. If you switched from File Browser, your existing setting is carried over. Changing it restarts the service, which signs everyone out once.
