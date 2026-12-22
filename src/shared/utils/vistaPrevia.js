/**
 * vistaPrevia.js — el token de «vista previa del borrador».
 *
 * Contrato con el back (tiendita, docs/CONTRATO-VISTA-PREVIA.md): si la SPA se abrió con
 * `?preview=<token>`, cada pedido a /api/public/* manda el header `X-Vista-Previa: <token>` y el
 * back sirve el BORRADOR (lo que el dueño está editando) con `no-store`. Sin token, todo igual.
 *
 * Reglas de este archivo:
 *  - El token vive en `sessionStorage` (NO localStorage): dura mientras se navega la pestaña de
 *    vista previa y muere con ella.
 *  - El token no se loguea ni se manda a analytics. No hay `console.*` acá, y `sinTokenVistaPrevia`
 *    lo saca de cualquier ruta antes de que salga hacia el tracking.
 *  - Con token NO se usa ninguna caché de pedidos: cada recarga trae el borrador fresco.
 *  - El header (y el salto de caché) van SÓLO en GET y HEAD: un POST no lee el borrador y el
 *    contrato del back dice que ahí no se manda.
 *  - Una vez guardado el token en sessionStorage se SACA de la barra de direcciones
 *    (`history.replaceState`): no queda en el historial, ni en un enlace copiado, ni en el
 *    `destino` del login.
 *
 * Las funciones de arriba son PURAS (reciben la URL y el storage) para poder probarlas en
 * `scripts/check-vista-previa.mjs`; las dos de abajo las atan al navegador.
 */

export const CLAVE_TOKEN = 'kt:preview'
export const PARAM_URL = 'preview'
export const HEADER = 'X-Vista-Previa'

// Un header sólo admite ASCII visible: un valor con espacios, saltos o acentos hace que `fetch`
// LANCE antes de salir y se caen todos los pedidos. Lo que no pasa el filtro no es un token.
const FORMATO = /^[\x21-\x7E]{1,512}$/

/** Devuelve el token si tiene forma de token, o ''. */
export function limpiarToken(valor) {
  const t = typeof valor === 'string' ? valor.trim() : ''
  return FORMATO.test(t) ? t : ''
}

/** El token que trae la URL (`?preview=…`), o ''. `href` puede ser una URL entera o sólo `?a=b`. */
export function tokenDeLaUrl(href) {
  try {
    const base = 'https://x.invalid'
    const url = String(href).startsWith('?') ? new URL(base + String(href)) : new URL(String(href), base)
    return limpiarToken(url.searchParams.get(PARAM_URL))
  } catch {
    return ''
  }
}

/**
 * El token vigente: el de la URL gana (y se guarda); si no viene, el que ya se guardó.
 * `storage` puede ser null/lanzar (modo privado): entonces el token sólo vale mientras esté en la URL.
 */
export function resolverToken(href, storage) {
  const enUrl = tokenDeLaUrl(href)
  if (enUrl) {
    try {
      storage?.setItem(CLAVE_TOKEN, enUrl)
    } catch {
      /* sessionStorage bloqueado: sin token persistente */
    }
    return enUrl
  }
  try {
    return limpiarToken(storage?.getItem(CLAVE_TOKEN))
  } catch {
    return ''
  }
}

/** ¿El método lee el borrador? Sólo GET y HEAD (el contrato del back: un POST no lleva el header). */
export function esLectura(metodo = 'GET') {
  const m = String(metodo ?? 'GET').toUpperCase()
  return m === 'GET' || m === 'HEAD'
}

/**
 * Header a sumar a un pedido: `{ 'X-Vista-Previa': token }`, o `{}` si no hay token (nunca vacío)
 * o si el método no es GET/HEAD.
 */
export function cabeceraVistaPrevia(token, metodo = 'GET') {
  const t = limpiarToken(token)
  return t && esLectura(metodo) ? { [HEADER]: t } : {}
}

/** ¿Se puede usar la caché de pedidos? Sólo sin token (y sólo importa en GET/HEAD). */
export function puedeUsarCache(token, metodo = 'GET') {
  return !(limpiarToken(token) && esLectura(metodo))
}

/** Opciones extra de `fetch`: con token en un GET/HEAD, `cache: 'no-store'` para que ni el navegador reuse nada. */
export function opcionesDeFetch(token, metodo = 'GET') {
  return limpiarToken(token) && esLectura(metodo) ? { cache: 'no-store' } : {}
}

// El nombre de un parámetro puede venir codificado (`%70review`, `pre+view`): se compara decodificado.
function nombreDeParametro(par) {
  const crudo = par.split('=')[0].replace(/\+/g, ' ')
  try {
    return decodeURIComponent(crudo)
  } catch {
    return crudo
  }
}

/**
 * Saca `?preview=…` de una ruta (`/x?a=1&preview=T#h` → `/x?a=1#h`) y deja el resto TAL CUAL
 * (sin re-codificar). Sirve para analytics, para el `destino` del login y para limpiar la barra.
 */
export function sinTokenVistaPrevia(ruta) {
  const s = String(ruta ?? '')
  const [sinHash, ...resto] = s.split('#')
  const [path, ...consulta] = sinHash.split('?')
  const query = consulta.join('?')
  const quedan = query.split('&').filter((p) => p && nombreDeParametro(p) !== PARAM_URL)
  return path + (quedan.length ? `?${quedan.join('&')}` : '') + (resto.length ? `#${resto.join('#')}` : '')
}

// ---------------------------------------------------------------------------
// Atado al navegador
// ---------------------------------------------------------------------------

// El servidor dejó de reconocer el token (venció o se rotó): para esta carga se lo ignora aunque
// la URL todavía lo traiga, así no se reenvía en cada pedido.
let vencido = false

function almacenSesion() {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null
  } catch {
    return null
  }
}

/**
 * Saca `?preview=…` de la barra de direcciones conservando el resto de la query y el hash.
 * Sólo si el token quedó realmente guardado en sessionStorage: si no, sacarlo de la URL lo
 * perdería en la próxima recarga. No navega ni recarga: `replaceState` conserva `history.state`
 * (el de react-router).
 */
function sacarTokenDeLaBarra(token, storage) {
  try {
    const { pathname, search, hash } = window.location
    const actual = pathname + search + hash
    const limpia = sinTokenVistaPrevia(actual)
    if (limpia === actual || storage?.getItem(CLAVE_TOKEN) !== token) return
    window.history.replaceState(window.history.state, '', limpia)
  } catch {
    /* sin history o storage: la URL queda como estaba */
  }
}

/** El token de vista previa de esta pestaña, o ''. Si viene en la URL lo deja guardado y lo saca de la barra. */
export function tokenVistaPrevia() {
  if (vencido || typeof window === 'undefined') return ''
  const storage = almacenSesion()
  const token = resolverToken(window.location.href, storage)
  if (token && tokenDeLaUrl(window.location.href)) sacarTokenDeLaBarra(token, storage)
  return token
}

/** El back dejó de reconocer el token (`preview_authorized: false`): se borra y no se reenvía. */
export function olvidarVistaPrevia() {
  vencido = true
  try {
    almacenSesion()?.removeItem(CLAVE_TOKEN)
  } catch {
    /* noop */
  }
}
