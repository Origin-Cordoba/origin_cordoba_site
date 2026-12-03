/* Who this site is, and its sister site. Change names and addresses here only. */

export const SITE_NAME = 'Origin Córdoba'

/** Where people write to about the tools. */
export const EMAIL = 'originthulium@gmail.com'

/** The sister site: games by the same people. Update the address if it gets its own domain. */
export const SISTER = {
  name: 'Origin Thulium',
  url: 'https://originthulium.vercel.app',
  what: 'games',
}

/** A full address on the sister site, e.g. sister('/games/high-on-fish'). */
export const sister = (path = '/') => SISTER.url.replace(/\/+$/, '') + path
