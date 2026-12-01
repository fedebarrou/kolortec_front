/**
 * loginRoute.js — a dónde vuelve la persona después de iniciar sesión, y qué se
 * le dice cuando el ingreso falla.
 *
 * Funciones puras (sin React ni window) para poder probarlas con node:
 * scripts/check-login.mjs.
 */

/**
 * Sólo un PATH del propio sitio. Una URL absoluta acá sería un open redirect:
 * alcanzaría con mandar a alguien a `/login?volver=https://sitio-falso` para que
 * termine ahí recién logueado. Se descarta todo lo que no arranque con UNA barra
 * (`//host` y `/\host` también apuntan afuera) y lo que vuelva al propio /login.
 */
export function destinoSeguro(valor) {
  if (typeof valor !== 'string') return '/'
  if (!/^\/(?![/\\])/.test(valor)) return '/'
  // Sin caracteres de control (un salto de línea colado en la URL).
  if ([...valor].some((c) => c.charCodeAt(0) < 32)) return '/'
  if (/^\/login(?:[/?#]|$)/.test(valor)) return '/'
  return valor
}

/** El link a /login que recuerda desde dónde se llegó. */
export function rutaLogin(rutaActual) {
  const destino = destinoSeguro(rutaActual)
  return destino === '/' ? '/login' : `/login?volver=${encodeURIComponent(destino)}`
}

/**
 * Los `?error=` con los que el backend devuelve a /login cuando el ingreso con
 * Google no termina (OAuthController::callbackPublic). Cada uno apunta a la
 * clave de traducción y a un texto de respaldo. Un código que no está acá cae
 * en el genérico: nunca se muestra el código crudo.
 */
const ERRORES = {
  email_no_verificado: [
    'pages.login.errors.emailNoVerificado',
    'Google no nos confirmó que ese mail sea tuyo. Verificalo en tu cuenta de Google o entrá con un código a tu mail.',
  ],
  auth_denied: [
    'pages.login.errors.denegado',
    'No pudimos iniciar tu sesión con esa cuenta. Probá con un código a tu mail o escribinos.',
  ],
  oauth_state: [
    'pages.login.errors.vencido',
    'El ingreso tardó demasiado o se abrió en otra pestaña. Probá de nuevo.',
  ],
  oauth_datos_incompletos: [
    'pages.login.errors.sinMail',
    'Google no nos pasó tu mail. Revisá los permisos o entrá con un código a tu mail.',
  ],
  account_no_detectado: [
    'pages.login.errors.generico',
    'No pudimos iniciar tu sesión. Probá de nuevo en un momento.',
  ],
}

const GENERICO = ['pages.login.errors.generico', 'No pudimos iniciar tu sesión. Probá de nuevo en un momento.']

/** @returns {[string, string] | null} [clave de traducción, texto de respaldo] */
export function errorDeLogin(codigo) {
  if (!codigo) return null
  return Object.hasOwn(ERRORES, codigo) ? ERRORES[codigo] : GENERICO
}

/** El mail tal como lo normaliza el backend: sin espacios y en minúsculas. */
export function normalizarMail(valor) {
  return String(valor ?? '').trim().toLowerCase()
}

/**
 * Lista de caracteres PERMITIDOS, no de prohibidos: letras, números y `. _ % + -` antes de la
 * arroba; dominio con letras, números, puntos y guiones. Comillas, `<>`, espacios, saltos de
 * línea y demás no pasan. Es el mismo criterio (ASCII) con el que el backend valida el mail, y
 * el mismo largo máximo (191). La validación que manda es la del backend: ésta sólo evita un
 * viaje inútil y le avisa a la persona al instante.
 */
export function mailValido(valor) {
  const mail = normalizarMail(valor)
  return mail.length <= 191 && /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(mail)
}

/** Sólo los dígitos del código, como mucho seis (admite pegar «123 456»). */
export function soloCodigo(valor) {
  return String(valor ?? '').replace(/\D/g, '').slice(0, 6)
}
