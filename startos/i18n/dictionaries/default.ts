export const DEFAULT_LANG = 'en_US'

const dict = {
  // main.ts
  'Starting FileBrowser Quantum': 0,
  'Web Interface': 1,
  'The web interface is ready': 2,
  'The web interface is not ready': 3,
  'Shared Volumes': 19,
  'Not available: ${names}': 20,
  'Shown as folders beside Internal Volume: ${names}': 21,
  'Not shown, their names differ only in letter case: ${names}': 24,

  // interfaces.ts
  'Web UI': 4,
  'The web interface of FileBrowser Quantum': 5,
  WebDAV: 22,
  'Map your files as a network drive using a FileBrowser Quantum API token as the password': 23,

  // actions/setAdminPassword.ts
  'Set Admin Password': 6,
  'Create or reset your admin user and password': 7,
  'Success!': 8,
  'Your admin username and password are below. Write them down or save them to a password manager.': 9,
  Username: 10,
  Password: 11,
  'Gives the admin account a new password and turns off its two-factor login, creating the account if it does not exist. Any password it had stops working, and the new one is shown only once.': 18,

  // actions/setExpiration.ts
  'Session Timeout': 12,
  'How long someone stays signed in to the web interface before having to log in again. A shorter time is safer where FileBrowser Quantum is opened on shared or public devices; a longer one means logging in less often.': 13,
  hours: 14,
  'Set Session Timeout': 15,
  'Determine how long a browser session lasts before it is automatically terminated': 16,

  // init/watchCredentials.ts
  'Create your admin user password': 17,
} as const

/**
 * Plumbing. DO NOT EDIT.
 */
export type I18nKey = keyof typeof dict
export type LangDict = Record<(typeof dict)[I18nKey], string>
export default dict
