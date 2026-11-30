import { i18n } from './i18n'
import { sdk } from './sdk'
import { sourceName, uiPort } from './utils'

export const setInterfaces = sdk.setupInterfaces(async ({ effects }) => {
  const main = sdk.MultiHost.of(effects, 'main')
  const mainOrigin = await main.bindPort(uiPort, {
    protocol: 'http',
  })
  const ui = sdk.createInterface(effects, {
    name: i18n('Web UI'),
    id: 'ui',
    description: i18n('The web interface of FileBrowser Quantum'),
    type: 'ui',
    masked: false,
    schemeOverride: null,
    username: null,
    path: '',
    query: {},
  })

  const webdav = sdk.createInterface(effects, {
    name: i18n('WebDAV'),
    id: 'webdav',
    description: i18n(
      'Map your files as a network drive, signing in with your FileBrowser Quantum username and password',
    ),
    type: 'api',
    masked: false,
    schemeOverride: null,
    username: null,
    path: `/dav/${sourceName}/`,
    query: {},
  })

  const uiReceipt = await mainOrigin.export([ui, webdav])

  return [uiReceipt]
})
