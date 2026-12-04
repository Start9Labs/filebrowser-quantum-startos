import { setupManifest } from '@start9labs/start-sdk'
import { long, short, switchAlert } from './i18n'

const dockerImage = 'gtstef/filebrowser'
const dockerVersion = '2.1.0-stable'
const dockerDigest =
  'sha256:17de8d0ac6a6bcfd5ef9aca43d6c0aa2fd031a07d6ee9b8a3b7c6c646efe35bf'
const sourceRevision = '487e52ab777ee0bc603e18bc895159638564b473'

export const manifest = setupManifest({
  id: 'filebrowser',
  title: 'FileBrowser Quantum',
  license: 'Apache-2.0',
  packageRepo: 'https://github.com/Start9Labs/filebrowser-quantum-startos',
  upstreamRepo: 'https://github.com/gtsteffaniak/filebrowser',
  marketingUrl: 'https://filebrowserquantum.com/',
  donationUrl: null,
  description: { short, long },
  preDownloadAlert: {
    message: switchAlert,
    when: { sourceVersion: '^2' },
  },
  // `data` is load-bearing: eight sibling packages mount it by name. `main` is
  // where a File Browser converted from StartOS 0.3.5.1 keeps its data.
  volumes: ['data', 'database', 'config', 'cache', 'main'],
  sharedVolumes: true,
  images: {
    legacy: {
      source: {
        dockerTag: `${dockerImage}:1.5.8-stable`,
      },
      arch: ['x86_64', 'aarch64'],
    },
    sqlite: {
      source: {
        dockerBuild: {
          workdir: '.',
          dockerfile: './sqlite.Dockerfile',
        },
      },
      arch: ['x86_64', 'aarch64'],
    },
    filebrowser: {
      source: {
        dockerBuild: {
          workdir: '.',
          dockerfile: './filebrowser.Dockerfile',
          buildArgs: {
            QUANTUM_RUNTIME: `${dockerImage}:${dockerVersion}@${dockerDigest}`,
            VERSION: dockerVersion,
            REVISION: sourceRevision,
          },
        },
      },
      arch: ['x86_64', 'aarch64'],
    },
  },
})
