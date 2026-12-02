import { FileHelper, z } from '@start9labs/start-sdk'
import { sdk } from '../sdk'

const shape = z.looseObject({
  // Switches and upgrade repairs must reject File Browser's install password.
  adminInitialized: z.boolean().optional().catch(undefined),
  // File Browser's flag, carried over by a switch; false until its password was set.
  adminPasswordSet: z.boolean().optional().catch(undefined),
})

export const storeJson = FileHelper.json(
  { base: sdk.volumes.config, subpath: 'startos.json' },
  shape,
)
