import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'
import { storeJson } from '../fileModels/store.json'
import { quantumUsesFileBrowserInstallPassword } from '../utils'

export const v_quantum_2_1_0_stable_1 = VersionInfo.of({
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
  },
  // The latest published unflavored File Browser version, which dependents' unflavored ranges accept.
}).satisfies('2.63.23:4')
