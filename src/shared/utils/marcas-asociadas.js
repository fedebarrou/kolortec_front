/**
 * marcas-asociadas — lo que /sumate hace con las «Marcas asociadas» que la cuenta cargó en el panel.
 *
 * FUNCIONES PURAS (sin DOM ni React) para probarlas en node: scripts/check-sumate-marcas.mjs.
 * La fuente es la MISMA de la tira de la portada (/public/marcas → mapMarcasToClientLogos); acá sólo se
 * decide qué se puede mostrar. Nada de lo que devuelve se inventa: si un dato no viene, no se dibuja.
 */

/**
 * Sólo http(s), y SIN usuario ni clave en la URL: el link lo escribe quien carga la marca en el panel, y un
 * `javascript:` no puede llegar a un href ni `https://usuario:clave@sitio` a un click. Devuelve la URL ya normalizada.
 */
export function enlaceSeguro(link) {
  if (typeof link !== 'string') return null
  const limpio = link.trim()
  if (!limpio) return null
  try {
    const u = new URL(limpio)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    if (u.username || u.password) return null
    return u.href
  } catch {
    return null
  }
}

/** Dominio legible del link de la marca (sin «www.»), o '' si no hay link usable. */
export function dominioDeLink(link) {
  const seguro = enlaceSeguro(link)
  if (!seguro) return ''
  try {
    return new URL(seguro).hostname.replace(/^www\./i, '')
  } catch {
    return ''
  }
}

/**
 * Lista de `{ name, logo, link, ... }` (salida de mapMarcasToClientLogos) → lista mostrable.
 * Se descarta lo que no sea un array o una marca sin nombre (no hay alt ni título que dibujar); el orden se conserva
 * y `link` queda sólo si es http(s).
 */
export function marcasMostrables(lista) {
  if (!Array.isArray(lista)) return []
  return lista
    .filter((m) => m && typeof m.name === 'string' && m.name.trim() !== '')
    .map((m) => ({
      ...m,
      name: m.name.trim(),
      logo: typeof m.logo === 'string' && m.logo ? m.logo : null,
      link: enlaceSeguro(m.link),
    }))
}
