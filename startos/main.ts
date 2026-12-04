import { configYaml } from './fileModels/config.yaml'
import { i18n } from './i18n'
import { sdk } from './sdk'
import {
  chownCommand,
  filebrowserEnv,
  folderPath,
  healthCommand,
  mountReadOnlyRoot,
  mounts,
  sharedFolders,
} from './utils'

export const main = sdk.setupMain(async ({ effects }) => {
  console.info(i18n('Starting FileBrowser Quantum'))

  // Each granted shared volume becomes a folder beside Internal Volume. Granting,
  // revoking or changing one re-runs main, which rebuilds the top level.
  const granted = await sdk.getSharedVolumes(effects).const()
  const { mountable, conflicting } = sharedFolders(granted)
  const subcontainer = sdk.SubContainer.of(
    effects,
    { imageId: 'filebrowser' },
    null,
    'filebrowser-sub',
  )
  await mountReadOnlyRoot(
    subcontainer,
    mountable.map(({ folder }) => folder),
  )
  await subcontainer.mount(mounts)

  const mounted: string[] = []
  const unavailable: string[] = []
  for (const { volume, folder } of mountable) {
    const outcome = await subcontainer.tryMountSharedVolume({
      id: volume.id,
      mountpoint: folderPath(folder),
      readonly: volume.readonly,
    })
    if (outcome.kind === 'mounted') mounted.push(folder)
    else unavailable.push(volume.name)
  }
  // set-expiration writes this file while the service is running, and Quantum
  // reads its config only at startup; re-running main on a change is what
  // restarts it so the new timeout applies.
  await configYaml.read().const(effects)

  return sdk.Daemons.of(effects)
    .addOneshot('chown', {
      subcontainer,
      exec: { command: chownCommand, user: 'root' },
      requires: [],
    })
    .addDaemon('primary', {
      subcontainer,
      exec: {
        command: sdk.useEntrypoint(),
        env: filebrowserEnv,
      },
      ready: {
        display: i18n('Web Interface'),
        fn: () =>
          sdk.healthCheck.runHealthScript(healthCommand, subcontainer, {
            message: () => i18n('The web interface is ready'),
            errorMessage: i18n('The web interface is not ready'),
          }),
      },
      requires: ['chown'],
    })
    .addHealthCheck('shared-volumes', () =>
      granted.length
        ? {
            ready: {
              display: i18n('Shared Volumes'),
              gracePeriod: 0,
              trigger: sdk.trigger.onceTrigger,
              fn: () =>
                unavailable.length || conflicting.length
                  ? {
                      result: 'failure' as const,
                      message: [
                        unavailable.length
                          ? i18n('Not available: ${names}', {
                              names: unavailable.join(', '),
                            })
                          : null,
                        conflicting.length
                          ? i18n(
                              'Not shown, their names differ only in letter case: ${names}',
                              {
                                names: conflicting
                                  .map(({ volume }) => volume.name)
                                  .join(', '),
                              },
                            )
                          : null,
                      ]
                        .filter((m) => m !== null)
                        .join(' '),
                    }
                  : {
                      result: 'success' as const,
                      message: i18n(
                        'Shown as folders beside Internal Volume: ${names}',
                        {
                          names: mounted.join(', '),
                        },
                      ),
                    },
            },
            requires: [],
          }
        : null,
    )
})
