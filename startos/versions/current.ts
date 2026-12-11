import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'
import { migrateSQLiteConfig } from '../utils'
import { switchFromFileBrowser } from './v1.5.8-stable_1-quantum'

export const current = VersionInfo.of({
  version: '#quantum:2.1.0-stable:3',
  releaseNotes: {
    en_US: 'Maintenance release with no user-visible changes.',
    es_ES: 'Versión de mantenimiento sin cambios visibles para el usuario.',
    de_DE: 'Wartungsversion ohne für Nutzer sichtbare Änderungen.',
    pl_PL: 'Wydanie konserwacyjne bez zmian widocznych dla użytkownika.',
    fr_FR: 'Version de maintenance sans changement visible pour l’utilisateur.',
  },
  migrations: {
    up: async () => {},
    down: IMPOSSIBLE,
    // The only way in from File Browser; keep it on whichever version is current.
    other: {
      ['^2']: {
        up: async ({ effects }) => {
          await switchFromFileBrowser(effects)
          await migrateSQLiteConfig(effects)
        },
      },
    },
  },
  // The latest published unflavored File Browser version, which dependents' unflavored ranges accept.
}).satisfies('2.63.23:4')
