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
const rootScoped = `EXISTS (SELECT 1 FROM json_each(users.user_data, '$.backendScopes') s
              WHERE json_extract(s.value, '$.path') = '/srv'
                AND json_extract(s.value, '$.scope') IN ('/', ''))`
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

-- Administrator sidebar link defaults: settings 'sidebarLinkDefaults' = { items: [{ link, enabled, enforced }] }.
-- Go stores the value as a BLOB, which SQLite's JSON functions would read as JSONB.
-- A default's target is relative to each account's scope. The defaults are rewritten in step 1b for
-- accounts scoped to '/', the one scope that stays put; a narrower account resolves a moved default
-- one level too deep. Quantum rejects every update to a non-admin account whose copy of an enforced
-- default differs from it, so a narrower non-admin's enforced copies follow the defaults.
CREATE TEMP TABLE _enforced AS
  SELECT DISTINCT ${linkTarget("i.value -> '$.link'")} AS target,
         ${underInternal(linkTarget("i.value -> '$.link'"))} AS moved
  FROM settings, json_each(CAST(settings.value AS TEXT), '$.items') i
  WHERE settings.key = 'sidebarLinkDefaults'
    AND json_extract(i.value, '$.enforced')
    AND ${movesLink("i.value -> '$.link'")};

-- 1. Sidebar links ($.settings.sidebarLinks[].target, sourceName = source path).
--    Targets are relative to the user's scope, so they need the prefix exactly for users whose
--    scope stays put ('/' or ''). The root link '/' stays the root. Users with a narrower scope
--    have their scope shifted in step 2 instead, so their own links are left alone. A narrower
--    non-admin's link that already equals a moved enforced copy is dropped: both open the same folder,
--    and Quantum keeps only the first of two links with one target.
UPDATE users SET user_data = json_set(user_data, '$.settings.sidebarLinks', (
  SELECT json_group_array(json(v)) FROM (
    SELECT CASE
        WHEN ${movesLink('l.value')}
         AND (${rootScoped} OR (NOT users.perm_admin AND ${linkTarget('l.value')} IN (SELECT target FROM _enforced)))
        THEN json_set(l.value, '$.target', ${underInternal(linkTarget('l.value'))})
        ELSE l.value END AS v
    FROM json_each(users.user_data, '$.settings.sidebarLinks') l
    WHERE ${rootScoped} OR users.perm_admin OR NOT (${movesLink('l.value')}
      AND ${linkTarget('l.value')} IN (SELECT moved FROM _enforced))
    ORDER BY l.key)))
WHERE (SELECT go FROM _go)
  AND json_type(user_data, '$.settings.sidebarLinks') = 'array';

-- 1b. Defaults, enabled, enforced or neither, are rewritten like a root-scoped account's links.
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
      'Requires StartOS 0.4.3 or later. **This update changes file paths and URLs: update bookmarks, mapped network drives and scripts afterwards.** Your files now sit in a folder called Internal Volume, so every path gains /Internal Volume, and shared volumes you grant to FileBrowser Quantum in StartOS appear as folders beside it. WebDAV has its own address, listed as WebDAV in StartOS; remap network drives to it. Accounts limited to a folder, share links, access rules and pinned items are carried over and keep pointing at the same files. Administrator sidebar defaults that point into a folder now point inside Internal Volume; for accounts limited to a folder, check those shortcuts afterwards. Remove those defaults before updating, or wait for a compatible migration. Accounts that could see everything still can, which now includes any shared volume you grant. Search results are incomplete for a while after updating, while the index is rebuilt.',
    es_ES:
      'Requiere StartOS 0.4.3 o posterior. **Esta actualización cambia las rutas y las URL de los archivos: después, actualiza marcadores, unidades de red asignadas y scripts.** Tus archivos están ahora en una carpeta llamada Internal Volume, así que cada ruta gana /Internal Volume, y los volúmenes compartidos que concedas a FileBrowser Quantum en StartOS aparecen como carpetas junto a ella. WebDAV tiene su propia dirección, que aparece como WebDAV en StartOS; vuelve a asignar las unidades de red a ella. Las cuentas limitadas a una carpeta, los enlaces de compartición, las reglas de acceso y los elementos fijados se conservan y siguen apuntando a los mismos archivos. Los accesos directos predeterminados de la barra lateral que apuntan a una carpeta ahora apuntan dentro de Internal Volume; en las cuentas limitadas a una carpeta, revisa esos accesos directos después. Elimina esos valores antes de actualizar o espera una migración compatible. Las cuentas que podían verlo todo siguen pudiendo, lo que ahora incluye cualquier volumen compartido que concedas. Los resultados de búsqueda estarán incompletos durante un tiempo tras actualizar, mientras se reconstruye el índice.',
    de_DE:
      'Erfordert StartOS 0.4.3 oder neuer. **Dieses Update ändert Dateipfade und URLs: Aktualisieren Sie danach Lesezeichen, verbundene Netzlaufwerke und Skripte.** Ihre Dateien liegen jetzt in einem Ordner namens Internal Volume, daher erhält jeder Pfad /Internal Volume, und geteilte Volumes, die Sie FileBrowser Quantum in StartOS freigeben, erscheinen als Ordner daneben. WebDAV hat eine eigene Adresse, die in StartOS als WebDAV aufgeführt ist; verbinden Sie Netzlaufwerke neu damit. Auf einen Ordner beschränkte Konten, Freigabelinks, Zugriffsregeln und angeheftete Elemente werden übernommen und zeigen weiter auf dieselben Dateien. Vom Administrator vorgegebene Seitenleisten-Verknüpfungen, die auf einen Ordner zeigen, zeigen jetzt in Internal Volume; prüfen Sie diese Verknüpfungen danach bei Konten, die auf einen Ordner beschränkt sind. Entfernen Sie diese Vorgaben vor dem Update oder warten Sie auf eine kompatible Migration. Konten, die alles sehen konnten, können das weiterhin – das schließt nun jedes freigegebene geteilte Volume ein. Suchergebnisse sind nach dem Update eine Zeit lang unvollständig, während der Index neu aufgebaut wird.',
    pl_PL:
      'Wymaga StartOS 0.4.3 lub nowszego. **Ta aktualizacja zmienia ścieżki i adresy URL plików: po niej zaktualizuj zakładki, podłączone dyski sieciowe i skrypty.** Twoje pliki znajdują się teraz w folderze o nazwie Internal Volume, więc każda ścieżka zyskuje /Internal Volume, a woluminy współdzielone, do których przyznasz FileBrowser Quantum dostęp w StartOS, pojawiają się jako foldery obok niego. WebDAV ma własny adres, widoczny w StartOS jako WebDAV; podłącz do niego dyski sieciowe na nowo. Konta ograniczone do folderu, linki udostępniania, reguły dostępu i przypięte elementy zostają przeniesione i nadal wskazują te same pliki. Domyślne skróty paska bocznego ustawione przez administratora, które wskazują folder, wskazują teraz wnętrze Internal Volume; w kontach ograniczonych do folderu sprawdź potem te skróty. Usuń te ustawienia przed aktualizacją albo poczekaj na zgodną migrację. Konta, które widziały wszystko, nadal widzą wszystko, co teraz obejmuje każdy przyznany wolumin współdzielony. Po aktualizacji wyniki wyszukiwania są przez pewien czas niepełne, dopóki indeks nie zostanie odbudowany.',
    fr_FR:
      'Nécessite StartOS 0.4.3 ou une version ultérieure. **Cette mise à jour modifie les chemins et les URL des fichiers : mettez ensuite à jour vos favoris, lecteurs réseau connectés et scripts.** Vos fichiers se trouvent désormais dans un dossier nommé Internal Volume, chaque chemin gagne donc /Internal Volume, et les volumes partagés que vous accordez à FileBrowser Quantum dans StartOS apparaissent comme des dossiers à côté. WebDAV dispose de sa propre adresse, indiquée comme WebDAV dans StartOS ; reconnectez-y vos lecteurs réseau. Les comptes limités à un dossier, les liens de partage, les règles d’accès et les éléments épinglés sont repris et pointent toujours vers les mêmes fichiers. Les raccourcis par défaut de la barre latérale définis par l’administrateur qui pointent vers un dossier pointent désormais dans Internal Volume ; pour les comptes limités à un dossier, vérifiez ensuite ces raccourcis. Supprimez ces paramètres avant la mise à jour ou attendez une migration compatible. Les comptes qui pouvaient tout voir le peuvent toujours, ce qui inclut désormais tout volume partagé accordé. Les résultats de recherche restent incomplets quelque temps après la mise à jour, pendant la reconstruction de l’index.',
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
