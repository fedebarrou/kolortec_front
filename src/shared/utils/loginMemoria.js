/**
 * loginMemoria.js — por dónde iba el ingreso con código, para cuando el diálogo se cierra a mitad
 * de camino.
 *
 * Si la persona ya pidió el código y cierra el diálogo (Escape, un click afuera, o lo cierra para ir
 * a buscar el mail), al reabrirlo tiene que volver al paso del código, con su mail y con la espera
 * del reenvío corriendo. Sin esto el formulario arrancaba de cero y el reenvío inmediato gastaba el
 * segundo de los 2 códigos cada 10 minutos que da el backend (joan REG-003).
 *
 * Vive en memoria de la pestaña (no en storage): es sólo el mail que la persona acaba de escribir y
 * la hora del pedido. Nunca el código.
 */
const VIGENCIA_MS = 10 * 60 * 1000 // lo que vive un código en el backend

let recordado = null // { mail, enviadoEn }

export function recordarCodigoPedido(mail) {
  recordado = { mail, enviadoEn: Date.now() }
}

export function olvidarCodigoPedido() {
  recordado = null
}

/** @returns {{ mail: string, segundosDesdeElEnvio: number } | null} null si no hay pedido vigente. */
export function codigoPedidoVigente() {
  if (!recordado) return null
  const pasados = Date.now() - recordado.enviadoEn
  if (pasados >= VIGENCIA_MS) {
    recordado = null
    return null
  }
  return { mail: recordado.mail, segundosDesdeElEnvio: Math.floor(pasados / 1000) }
}
