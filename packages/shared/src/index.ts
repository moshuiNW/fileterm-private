export const APP_NAME = 'InkPier'
export const FILETERM_REPOSITORY = 'moshuiNW/fileterm-private'
export const FILETERM_PROJECT_URL = 'https://github.com/' + FILETERM_REPOSITORY
export const FILETERM_RELEASES_URL = FILETERM_PROJECT_URL + '/releases'

export function filetermReleaseUrl(tag?: string) {
  return tag && tag !== '.' && tag !== '..'
    ? FILETERM_RELEASES_URL + '/tag/' + encodeURIComponent(tag)
    : FILETERM_RELEASES_URL
}

export const TRANSFER_HISTORY_LIMIT = 200
export * from './connection-host.js'
