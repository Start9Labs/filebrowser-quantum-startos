import { IMPOSSIBLE, T, VersionInfo } from '@start9labs/start-sdk'
import * as fs from 'fs/promises'
import * as path from 'path'
import { sdk } from '../sdk'
import {
  cachePath,
  configFile,
  configPath,
  convertFileBrowserDatabase,
  databaseFile,
  databasePath,
  healthCommand,
  legacyDatabaseName,
  migrateSQLiteConfig,
  nonEmptyFile,
  rootPath,
} from '../utils'
import { switchFromFileBrowser } from './v1.5.8-stable_1-quantum'

// A stored source path moved into the package's folder; the source root becomes the folder itself.
const underInternal = (expr: string) =>
  `'/Internal Volume' || CASE WHEN ${expr} IN ('/', '') THEN '' WHEN ${expr} LIKE '/%' THEN ${expr} ELSE '/' || ${expr} END`

const linkTarget = (link: string) => `json_extract(${link}, '$.target')`
const movesLink = (link: string) =>
  `COALESCE(NULLIF(TRIM(json_extract(${link}, '$.category')), ''), 'source') GLOB 'source*' AND json_extract(${link}, '$.sourceName') = '/srv' AND ${linkTarget(link)} NOT IN ('/', '')`

// Guarded by its own marker row, so a second run changes nothing.
const moveUnderInternalSql = (hasFolderQuotas: boolean) => `
-- Moves everything keyed under source '/srv' one level down into '/Internal Volume'.
-- A scope of '/' (or '') stays '/', admin or not; only narrower scopes gain '/Internal Volume'.
.bail on
BEGIN IMMEDIATE;

CREATE TABLE IF NOT EXISTS startos_migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL);
CREATE TEMP TABLE _go AS
  SELECT NOT EXISTS (SELECT 1 FROM startos_migrations WHERE name = 'srv-to-srv-Internal') AS go;

-- Administrator sidebar link templates: settings 'sidebarLinkDefaults' = { items: [{ link, enabled, enforced }] }.
-- Go stores the value as a BLOB, which SQLite's JSON functions would read as JSONB.
CREATE TEMP TABLE _enforced AS
  SELECT DISTINCT ${linkTarget("i.value -> '$.link'")} AS target
  FROM settings, json_each(CAST(settings.value AS TEXT), '$.items') i
  WHERE settings.key = 'sidebarLinkDefaults'
    AND json_extract(i.value, '$.enforced')
    AND ${movesLink("i.value -> '$.link'")};

-- Every shortcut keeps its destination and every enforced copy equals its template. One template
-- cannot serve a root-scoped account (T becomes /Internal Volume/T) and a narrower non-admin one
-- (T stays T) at once, so a database with both an enforced folder template and a narrower non-admin
-- account is rejected before anything changes; the transaction rolls back and a retry starts clean.
CREATE TEMP TABLE _sidebar_destinations (
  compatible INTEGER CONSTRAINT "FileBrowser Quantum cannot keep enforced sidebar shortcuts pointing at the same folders for accounts limited to a folder. Before updating, in Settings under Sidebar link defaults, stop enforcing every shortcut other than the top-level Data link, or remove the folder limit from every non-admin account; then update again." CHECK (compatible = 1)
);
INSERT INTO _sidebar_destinations SELECT 0
WHERE (SELECT go FROM _go)
  AND EXISTS (SELECT 1 FROM _enforced)
  AND EXISTS (SELECT 1 FROM users u, json_each(u.user_data, '$.backendScopes') s
              WHERE NOT u.perm_admin
                AND json_extract(s.value, '$.path') = '/srv'
                AND json_extract(s.value, '$.scope') NOT IN ('/', ''));
DROP TABLE _sidebar_destinations;

-- 1. Sidebar links ($.settings.sidebarLinks[].target, sourceName = source path).
--    Targets are relative to the user's scope, so they need the prefix exactly for users whose
--    scope stays put ('/' or ''). The root link '/' stays the root. Users with a narrower scope
--    have their scope shifted in step 2 instead, so their links are left alone.
UPDATE users SET user_data = json_set(user_data, '$.settings.sidebarLinks', (
  SELECT json_group_array(json(v)) FROM (
    SELECT CASE
        WHEN ${movesLink('l.value')}
         AND EXISTS (SELECT 1 FROM json_each(users.user_data, '$.backendScopes') s
                      WHERE json_extract(s.value, '$.path') = '/srv'
                        AND json_extract(s.value, '$.scope') IN ('/', ''))
        THEN json_set(l.value, '$.target', ${underInternal(linkTarget('l.value'))})
        ELSE l.value END AS v
    FROM json_each(users.user_data, '$.settings.sidebarLinks') l ORDER BY l.key)))
WHERE (SELECT go FROM _go)
  AND json_type(user_data, '$.settings.sidebarLinks') = 'array';

-- 1b. Templates are written against the source root, like a root-scoped account's links.
UPDATE settings SET value = json_set(CAST(value AS TEXT), '$.items', (
  SELECT json_group_array(json(v)) FROM (
    SELECT CASE
        WHEN ${movesLink("i.value -> '$.link'")}
        THEN json_set(i.value, '$.link.target', ${underInternal(linkTarget("i.value -> '$.link'"))})
        ELSE i.value END AS v
    FROM json_each(CAST(settings.value AS TEXT), '$.items') i ORDER BY i.key)))
WHERE (SELECT go FROM _go)
  AND key = 'sidebarLinkDefaults'
  AND json_type(CAST(value AS TEXT), '$.items') = 'array';

-- 2. Scopes ($.backendScopes[] with path = '/srv'): S -> '/Internal Volume' || S for S not in ('/', '').
UPDATE users SET user_data = json_set(user_data, '$.backendScopes', (
  SELECT json_group_array(json(v)) FROM (
    SELECT CASE
        WHEN json_extract(s.value, '$.path') = '/srv'
         AND json_extract(s.value, '$.scope') NOT IN ('/', '')
        THEN json_set(s.value, '$.scope', ${underInternal("json_extract(s.value, '$.scope')")})
        ELSE s.value END AS v
    FROM json_each(users.user_data, '$.backendScopes') s ORDER BY s.key)))
WHERE (SELECT go FROM _go)
  AND json_type(user_data, '$.backendScopes') = 'array';

-- 3. Pinned items ($.pinnedItems."/srv" = { "<index dir path, trailing slash>": [names] }).
--    Keys are full index paths (not scope-relative), so every key is prefixed for every user.
UPDATE users SET user_data = json_set(user_data, '$.pinnedItems."/srv"', (
  SELECT json_group_object('/Internal Volume' || p.key, json(p.value))
  FROM json_each(users.user_data, '$.pinnedItems."/srv"') p))
WHERE (SELECT go FROM _go)
  AND json_type(user_data, '$.pinnedItems."/srv"') = 'object';

-- 4. Shares: path is the full index path, no trailing slash ('/docs/b.txt', '/docs/sub').
UPDATE shares SET path = ${underInternal('path')}
WHERE (SELECT go FROM _go) AND source = '/srv';

-- 5. Access rules: full index path, directories with a trailing slash ('/docs/sub/', root '/').
--    Two passes because of UNIQUE(source, path). The prefix is lowercase because Quantum 2.1.0
--    matches rules by lowercased path, and lowercases existing rows only once, on its first start:
--    a row written with capitals after that would never match again.
UPDATE access_rules SET path = char(1) || path WHERE (SELECT go FROM _go) AND source = '/srv';
UPDATE access_rules SET path = '/internal volume' || CASE WHEN substr(path, 2) LIKE '/%' THEN '' ELSE '/' END || substr(path, 2)
WHERE (SELECT go FROM _go) AND source = '/srv' AND path LIKE char(1) || '%';

-- 6. Folder quotas: full index path, no trailing slash. The table first appears in Quantum 2.1.0.
${
  hasFolderQuotas
    ? `UPDATE quotas SET path = ${underInternal('path')}
WHERE (SELECT go FROM _go) AND source = '/srv';`
    : ''
}

-- 7. index_info: cached scan statistics keyed by top-level directory; drop so they are rebuilt.
DELETE FROM index_info WHERE (SELECT go FROM _go) AND path = '/srv';

INSERT OR IGNORE INTO startos_migrations (name, applied_at) VALUES ('srv-to-srv-Internal', strftime('%s', 'now'));
DROP TABLE _go;
DROP TABLE _enforced;
COMMIT;
`

/**
 * Carries a database written while the `data` volume was the whole source
 * over to the layout where it is the `Internal Volume` folder inside it: every stored
 * path gains that folder. An account that had the whole source keeps it.
 */
async function moveUnderInternalFolder(effects: T.Effects) {
  const { database, cache } = sdk.volumes
  if (!(await nonEmptyFile(database.subpath(path.basename(databaseFile))))) {
    // Nothing has been stored yet, or it is still in the legacy database,
    // which Quantum only imports when it starts.
    if (!(await nonEmptyFile(database.subpath(legacyDatabaseName)))) return
    await importLegacyDatabase(effects)
  }
  const script = 'move-under-internal.sql'
  try {
    await sdk.SubContainer.withTemp(
      effects,
      { imageId: 'sqlite' },
      sdk.Mounts.of().mountVolume({
        volumeId: 'database',
        subpath: null,
        mountpoint: databasePath,
        readonly: false,
      }),
      'move-under-internal',
      async (sub) => {
        const { stdout } = await sub.execFail([
          'sqlite3',
          '-bail',
          databaseFile,
          "SELECT EXISTS (SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'quotas');",
        ])
        await fs.writeFile(
          database.subpath(script),
          moveUnderInternalSql(String(stdout).trim() === '1'),
        )
        await sub.execFail(
          ['sqlite3', '-bail', databaseFile, `.read ${databasePath}/${script}`],
          { user: 'root', timeout: null },
        )
      },
    )
  } finally {
    await fs.rm(database.subpath(script), { force: true })
  }
  // The search index lives outside the database and would keep answering
  // with the old paths; Quantum rebuilds it.
  await fs.rm(cache.subpath('sql'), { recursive: true, force: true })
}

// Runs Quantum once, in the layout the legacy database was written for, so
// its importer creates the SQLite database before the paths are moved.
async function importLegacyDatabase(effects: T.Effects) {
  await migrateSQLiteConfig(effects)
  await sdk.SubContainer.withTemp(
    effects,
    { imageId: 'filebrowser' },
    sdk.Mounts.of()
      .mountVolume({
        volumeId: 'data',
        subpath: null,
        mountpoint: rootPath,
        readonly: false,
      })
      .mountVolume({
        volumeId: 'database',
        subpath: null,
        mountpoint: databasePath,
        readonly: false,
      })
      .mountVolume({
        volumeId: 'config',
        subpath: null,
        mountpoint: configPath,
        readonly: false,
      })
      .mountVolume({
        volumeId: 'cache',
        subpath: null,
        mountpoint: cachePath,
        readonly: false,
      }),
    'import-filebrowser',
    async (subcontainer) => {
      await subcontainer.execFail(
        ['chown', '-R', '1000:1000', databasePath, configPath, cachePath],
        { user: 'root', timeout: null },
      )
      await sdk.Daemons.of(effects)
        .addDaemon('import', {
          subcontainer,
          exec: {
            command: sdk.useEntrypoint(),
            env: {
              FILEBROWSER_CONFIG: configFile,
              FILEBROWSER_DATABASE_PATH: databaseFile,
            },
          },
          ready: {
            display: null,
            fn: () =>
              sdk.healthCheck.runHealthScript(healthCommand, subcontainer, {
                errorMessage: 'Waiting for the legacy database import',
              }),
          },
          requires: [],
        })
        .runUntilSuccess(null)
    },
  )
}

export const current = VersionInfo.of({
  version: '#quantum:2.1.0-stable:1',
  releaseNotes: {
    en_US:
      'Requires StartOS 0.4.3 or later. **This update changes file paths and URLs: update bookmarks, mapped network drives and scripts afterwards.** Your files now sit in a folder called Internal Volume, so every path gains /Internal Volume, and shared volumes you grant to FileBrowser Quantum in StartOS appear as folders beside it. WebDAV has its own address, listed as WebDAV in StartOS; remap network drives to it. Accounts limited to a folder, share links, access rules and pinned items are carried over and keep pointing at the same files. This update will not proceed if it cannot preserve enforced sidebar shortcuts for folder-restricted accounts. Accounts that could see everything still can, which now includes any shared volume you grant. Search results are incomplete for a while after updating, while the index is rebuilt.',
    es_ES:
      'Requiere StartOS 0.4.3 o posterior. **Esta actualización cambia las rutas y las URL de los archivos: después, actualiza marcadores, unidades de red asignadas y scripts.** Tus archivos están ahora en una carpeta llamada Internal Volume, así que cada ruta gana /Internal Volume, y los volúmenes compartidos que concedas a FileBrowser Quantum en StartOS aparecen como carpetas junto a ella. WebDAV tiene su propia dirección, que aparece como WebDAV en StartOS; vuelve a asignar las unidades de red a ella. Las cuentas limitadas a una carpeta, los enlaces de compartición, las reglas de acceso y los elementos fijados se conservan y siguen apuntando a los mismos archivos. Esta actualización no continuará si no puede conservar los accesos directos obligatorios de la barra lateral de las cuentas limitadas a una carpeta. Las cuentas que podían verlo todo siguen pudiendo, lo que ahora incluye cualquier volumen compartido que concedas. Los resultados de búsqueda estarán incompletos durante un tiempo tras actualizar, mientras se reconstruye el índice.',
    de_DE:
      'Erfordert StartOS 0.4.3 oder neuer. **Dieses Update ändert Dateipfade und URLs: Aktualisieren Sie danach Lesezeichen, verbundene Netzlaufwerke und Skripte.** Ihre Dateien liegen jetzt in einem Ordner namens Internal Volume, daher erhält jeder Pfad /Internal Volume, und geteilte Volumes, die Sie FileBrowser Quantum in StartOS freigeben, erscheinen als Ordner daneben. WebDAV hat eine eigene Adresse, die in StartOS als WebDAV aufgeführt ist; verbinden Sie Netzlaufwerke neu damit. Auf einen Ordner beschränkte Konten, Freigabelinks, Zugriffsregeln und angeheftete Elemente werden übernommen und zeigen weiter auf dieselben Dateien. Dieses Update wird nicht fortgesetzt, wenn es erzwungene Seitenleisten-Verknüpfungen ordnerbeschränkter Konten nicht erhalten kann. Konten, die alles sehen konnten, können das weiterhin – das schließt nun jedes freigegebene geteilte Volume ein. Suchergebnisse sind nach dem Update eine Zeit lang unvollständig, während der Index neu aufgebaut wird.',
    pl_PL:
      'Wymaga StartOS 0.4.3 lub nowszego. **Ta aktualizacja zmienia ścieżki i adresy URL plików: po niej zaktualizuj zakładki, podłączone dyski sieciowe i skrypty.** Twoje pliki znajdują się teraz w folderze o nazwie Internal Volume, więc każda ścieżka zyskuje /Internal Volume, a woluminy współdzielone, do których przyznasz FileBrowser Quantum dostęp w StartOS, pojawiają się jako foldery obok niego. WebDAV ma własny adres, widoczny w StartOS jako WebDAV; podłącz do niego dyski sieciowe na nowo. Konta ograniczone do folderu, linki udostępniania, reguły dostępu i przypięte elementy zostają przeniesione i nadal wskazują te same pliki. Ta aktualizacja nie będzie kontynuowana, jeśli nie może zachować wymuszonych skrótów na pasku bocznym kont ograniczonych do folderu. Konta, które widziały wszystko, nadal widzą wszystko, co teraz obejmuje każdy przyznany wolumin współdzielony. Po aktualizacji wyniki wyszukiwania są przez pewien czas niepełne, dopóki indeks nie zostanie odbudowany.',
    fr_FR:
      'Nécessite StartOS 0.4.3 ou une version ultérieure. **Cette mise à jour modifie les chemins et les URL des fichiers : mettez ensuite à jour vos favoris, lecteurs réseau connectés et scripts.** Vos fichiers se trouvent désormais dans un dossier nommé Internal Volume, chaque chemin gagne donc /Internal Volume, et les volumes partagés que vous accordez à FileBrowser Quantum dans StartOS apparaissent comme des dossiers à côté. WebDAV dispose de sa propre adresse, indiquée comme WebDAV dans StartOS ; reconnectez-y vos lecteurs réseau. Les comptes limités à un dossier, les liens de partage, les règles d’accès et les éléments épinglés sont repris et pointent toujours vers les mêmes fichiers. Cette mise à jour ne se poursuivra pas si elle ne peut pas préserver les raccourcis imposés de la barre latérale des comptes limités à un dossier. Les comptes qui pouvaient tout voir le peuvent toujours, ce qui inclut désormais tout volume partagé accordé. Les résultats de recherche restent incomplets quelque temps après la mise à jour, pendant la reconstruction de l’index.',
  },
  migrations: {
    up: async ({ effects }) => moveUnderInternalFolder(effects),
    down: IMPOSSIBLE,
    // The only way in from File Browser; keep it on whichever version is current.
    other: {
      ['^2']: {
        up: async ({ effects }) => {
          await switchFromFileBrowser(effects)
          await convertFileBrowserDatabase(effects)
          await migrateSQLiteConfig(effects)
        },
      },
    },
  },
  // The latest published unflavored File Browser version, which dependents' unflavored ranges accept.
}).satisfies('2.63.23:4')
