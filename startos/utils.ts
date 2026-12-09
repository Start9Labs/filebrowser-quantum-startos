import { SubContainer, T, YAML } from '@start9labs/start-sdk'
import { execFile } from 'child_process'
import * as fs from 'fs/promises'
import { promisify } from 'util'
import type { manifest } from './manifest'
import { sdk } from './sdk'

// Upstream defaults to 80. The image runs as uid 1000 with no
// CAP_NET_BIND_SERVICE, and a subcontainer keeps the kernel's 1024 floor.
export const uiPort = 8080
export const healthCommand: [string, ...string[]] = [
  'curl',
  '--fail',
  '--silent',
  `http://localhost:${uiPort}/health`,
]
export const rootPath = '/srv'
export const dataFolder = 'Internal Volume'
export const sourceName = 'Data'
export const folderPath = (name: string) => `${rootPath}/${name}`
export const dataPath = folderPath(dataFolder)
export const databasePath = '/database'
export const configPath = '/config'
export const cachePath = '/cache'

// Quantum needs EROFS at the volume entry to stop recursive removal.
export async function mountReadOnlyRoot(
  subcontainer: SubContainer<typeof manifest>,
  sharedFolders: readonly string[],
) {
  const sourceRoot = await subcontainer.subpath(rootPath)
  for (const folder of [dataFolder, ...sharedFolders]) {
    await fs.mkdir(await subcontainer.subpath(folderPath(folder)), {
      recursive: true,
    })
  }
  await promisify(execFile)('start-container', [
    'bind-mount',
    '--source',
    sourceRoot,
    '--target',
    sourceRoot,
    '--readonly',
  ])
}

const maxFolderBytes = 255
const sharedFolderFallbackPrefix = '_shared-'

const quantumLowercaseOverrides = new Map([
  ['\u0130', 'i'],
  ['\ua7ce', '\ua7cf'],
  ['\ua7d2', '\ua7d3'],
  ['\ua7d4', '\ua7d5'],
])

// Quantum's access-rule key: Go's Unicode 17 lowercase, ahead of StartOS's ICU 76.
const ruleKey = (folder: string) =>
  Array.from(folder, (character) => {
    const codePoint = character.codePointAt(0)
    if (codePoint !== undefined && codePoint >= 0x16ea0 && codePoint <= 0x16eb8)
      return String.fromCodePoint(codePoint + 0x1b)
    return quantumLowercaseOverrides.get(character) ?? character.toLowerCase()
  }).join('')

// Distinct grants never share a mountpoint. Reused bare names retain stored paths.
export function sharedFolderName({ id, name }: T.GrantedSharedVolume): string {
  const folder = name === dataFolder || name.startsWith('_') ? `_${name}` : name
  if (
    ruleKey(folder) !== ruleKey(dataFolder) &&
    !folder.includes('\\') &&
    Buffer.byteLength(folder) <= maxFolderBytes
  )
    return folder
  const suffix = ` (${id})`
  let label = sharedFolderFallbackPrefix
  let budget = maxFolderBytes - Buffer.byteLength(label + suffix)
  for (const character of name.replaceAll('\\', '-')) {
    budget -= Buffer.byteLength(character)
    if (budget < 0) break
    label += character
  }
  return `${label}${suffix}`
}

// Grants whose folders share an access-rule key are never mounted.
export function sharedFolders(volumes: T.GrantedSharedVolume[]) {
  const named = volumes.map((volume) => ({
    volume,
    folder: sharedFolderName(volume),
  }))
  const counts = new Map<string, number>()
  for (const { folder } of named)
    counts.set(ruleKey(folder), (counts.get(ruleKey(folder)) ?? 0) + 1)
  const unique = (folder: string) => counts.get(ruleKey(folder)) === 1
  return {
    mountable: named.filter(({ folder }) => unique(folder)),
    conflicting: named.filter(({ folder }) => !unique(folder)),
  }
}

export const legacyDatabaseName = 'filebrowser.db'
export const legacyDatabaseFile = `${databasePath}/${legacyDatabaseName}`
const databaseName = 'filebrowser.sqlite'
export const databaseFile = `${databasePath}/${databaseName}`
export const configFile = `${configPath}/config.yaml`
// The image defaults to paths outside the mounted volumes.
export const filebrowserEnv = {
  FILEBROWSER_CONFIG: configFile,
  FILEBROWSER_DATABASE_PATH: databaseFile,
}

export const adminUsername = 'admin'
// File Browser's install-time admin password, replaced by its Set Admin Password.
export const fileBrowserInstallPassword = 'taxationistheft'

// Matches the File Browser package's default, so a switch does not silently
// change how long sessions last.
export const defaultSessionHours = 12

// Quantum runs as uid 1000 and fsyncs a probe file into cacheDir on every
// start, treating an I/O error there as fatal.
export const chownCommand: [string, ...string[]] = [
  'chown',
  '-R',
  '1000:1000',
  dataPath,
  databasePath,
  configPath,
  cachePath,
]

export const randomPassword = {
  charset: 'a-z,A-Z,1-9',
  len: 22,
}

export const nonEmptyFile = (path: string) =>
  fs.stat(path).then(
    (s) => s.isFile() && s.size > 0,
    () => false,
  )

export async function migrateSQLiteConfig(effects: T.Effects) {
  const { configYaml } = await import('./fileModels/config.yaml')
  await configYaml.merge(effects, {})
  const config = await configYaml.read().once()
  if (!config) throw new Error('FileBrowser configuration is missing')
  delete config.server.port
  config.server.database.migrateFrom = (await nonEmptyFile(
    sdk.volumes.database.subpath(legacyDatabaseName),
  ))
    ? legacyDatabaseFile
    : ''
  await configYaml.write(effects, config)
}

async function acceptsFileBrowserInstallPassword(
  subcontainer: SubContainer<typeof manifest>,
): Promise<boolean> {
  return (
    (
      await subcontainer.exec([
        'curl',
        '--fail',
        '--silent',
        '--output',
        '/dev/null',
        '-X',
        'POST',
        '-H',
        `X-Password: ${fileBrowserInstallPassword}`,
        `http://localhost:${uiPort}/api/auth/login?username=${adminUsername}`,
      ])
    ).exitCode === 0
  )
}

// Checks SQLite when present, not its retained BoltDB import source.
export async function quantumUsesFileBrowserInstallPassword(
  effects: T.Effects,
): Promise<boolean> {
  if (
    !(await nonEmptyFile(sdk.volumes.database.subpath(databaseName))) &&
    !(await nonEmptyFile(sdk.volumes.database.subpath(legacyDatabaseName)))
  )
    return false
  const { configYaml } = await import('./fileModels/config.yaml')
  const config = await configYaml.read().once()
  if (!config) throw new Error('FileBrowser configuration is missing')
  const probeConfigName = 'config.check-admin.yaml'
  const probeConfigFile = `${configPath}/${probeConfigName}`
  await fs.writeFile(
    sdk.volumes.config.subpath(probeConfigName),
    YAML.stringify({
      ...config,
      http: {
        ...config.http,
        listen: '127.0.0.1',
        baseURL: '/',
        socket: '',
        tlsKey: '',
        tlsCert: '',
      },
    }),
  )
  let installPasswordWorks = false
  try {
    await sdk.SubContainer.withTemp(
      effects,
      { imageId: 'filebrowser' },
      mounts,
      'check-admin',
      async (subcontainer) => {
        await subcontainer.execFail(chownCommand, {
          user: 'root',
          timeout: null,
        })
        await sdk.Daemons.of(effects)
          .addDaemon('check-admin', {
            subcontainer,
            exec: {
              command: ['filebrowser'],
              env: { ...filebrowserEnv, FILEBROWSER_CONFIG: probeConfigFile },
            },
            ready: {
              display: null,
              fn: async () => {
                const health = await sdk.healthCheck.runHealthScript(
                  healthCommand,
                  subcontainer,
                  { errorMessage: 'Waiting to check the admin password' },
                )
                if (health.result === 'success')
                  installPasswordWorks =
                    await acceptsFileBrowserInstallPassword(subcontainer)
                return health
              },
            },
            requires: [],
          })
          .runUntilSuccess(null)
      },
    )
  } finally {
    await fs.rm(sdk.volumes.config.subpath(probeConfigName), { force: true })
  }
  return installPasswordWorks
}

// Resolves true when the converted admin still accepts File Browser's install password.
export async function convertFileBrowserDatabase(
  effects: T.Effects,
): Promise<boolean> {
  if (!(await nonEmptyFile(sdk.volumes.database.subpath(legacyDatabaseName))))
    return false
  const { configYaml } = await import('./fileModels/config.yaml')
  await configYaml.merge(effects, {})
  const config = await configYaml.read().once()
  if (!config) throw new Error('FileBrowser configuration is missing')
  const { http, ...legacyConfig } = config
  const legacyConfigFile = `${configPath}/config.v1.yaml`
  await fs.writeFile(
    sdk.volumes.config.subpath('config.v1.yaml'),
    YAML.stringify({
      ...legacyConfig,
      server: {
        ...legacyConfig.server,
        port: http.port,
        listen: '127.0.0.1',
        database: legacyDatabaseFile,
      },
    }),
  )
  let installPasswordWorks = false
  try {
    await sdk.SubContainer.withTemp(
      effects,
      { imageId: 'legacy' },
      mounts,
      'convert-filebrowser',
      async (subcontainer) => {
        await subcontainer.execFail(chownCommand, {
          user: 'root',
          timeout: null,
        })
        // SQLite's importer cannot translate File Browser's legacy `perm` fields.
        await sdk.Daemons.of(effects)
          .addDaemon('convert', {
            subcontainer,
            exec: {
              command: ['filebrowser'],
              env: {
                FILEBROWSER_CONFIG: legacyConfigFile,
                FILEBROWSER_DATABASE: legacyDatabaseFile,
                FILEBROWSER_DISABLE_AUTOMATIC_BACKUP: 'true',
              },
            },
            ready: {
              display: null,
              fn: async () => {
                const health = await sdk.healthCheck.runHealthScript(
                  healthCommand,
                  subcontainer,
                  {
                    errorMessage:
                      'Waiting for File Browser database conversion',
                  },
                )
                if (health.result === 'success')
                  installPasswordWorks =
                    await acceptsFileBrowserInstallPassword(subcontainer)
                return health
              },
            },
            requires: [],
          })
          .runUntilSuccess(null)
      },
    )
  } finally {
    await fs.rm(sdk.volumes.config.subpath('config.v1.yaml'), { force: true })
  }
  return installPasswordWorks
}

export const mountsForDataPath = (mountpoint: string) =>
  sdk.Mounts.of()
    .mountVolume({
      volume: sdk.volumes.data,
      subpath: null,
      mountpoint,
      readonly: false,
    })
    .mountVolume({
      volume: sdk.volumes.database,
      subpath: null,
      mountpoint: databasePath,
      readonly: false,
    })
    .mountVolume({
      volume: sdk.volumes.config,
      subpath: null,
      mountpoint: configPath,
      readonly: false,
    })
    .mountVolume({
      volume: sdk.volumes.cache,
      subpath: null,
      mountpoint: cachePath,
      readonly: false,
    })

export const mounts = mountsForDataPath(dataPath)
