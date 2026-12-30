export function parseApiOrigin(value = '', development = false) {
  if (!value) return ''
  const url = new URL(value)
  const local = development && url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  if ((url.protocol !== 'https:' && !local) || url.origin !== value.replace(/\/$/, ''))
    throw TypeError('VITE_HUMAN_API_URL must be an HTTPS origin without a path.')
  return url.origin
}

export const apiOrigin = parseApiOrigin(import.meta.env?.VITE_HUMAN_API_URL, import.meta.env?.DEV)
