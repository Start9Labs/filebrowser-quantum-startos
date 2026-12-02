import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'
import { storeJson } from '../fileModels/store.json'
import {
  migrateSQLiteConfig,
  quantumUsesFileBrowserInstallPassword,
} from '../utils'
import { switchFromFileBrowser } from './v1.5.8-stable_1-quantum'

export const current = VersionInfo.of({
  version: '#quantum:2.1.0-stable:1',
  releaseNotes: {
    en_US: `After a switch from a File Browser whose admin password was never set, FileBrowser Quantum now waits for Set Admin Password before it starts.`,
    es_ES: `Tras cambiar desde un File Browser cuya contraseña de administrador nunca se estableció, FileBrowser Quantum ahora espera a Establecer contraseña de administrador antes de iniciarse.`,
    de_DE: `Nach einem Wechsel von einem File Browser, dessen Administrator-Passwort nie festgelegt wurde, wartet FileBrowser Quantum jetzt vor dem Start auf „Administrator-Passwort festlegen“.`,
    pl_PL: `Po przejściu z File Browser, w którym nigdy nie ustawiono hasła administratora, FileBrowser Quantum przed uruchomieniem czeka teraz na „Ustaw hasło administratora”.`,
    fr_FR: `Après une bascule depuis un File Browser dont le mot de passe administrateur n’a jamais été défini, FileBrowser Quantum attend désormais Définir le mot de passe administrateur avant de démarrer.`,
  },
  migrations: {
    up: async ({ effects }) => {
      if (
        (await storeJson.read((s) => s.adminPasswordSet).once()) === false ||
        (await quantumUsesFileBrowserInstallPassword(effects))
      )
        await storeJson.merge(effects, { adminInitialized: false })
    },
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
