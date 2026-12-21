/**
 * Números de WhatsApp de la CUENTA, normalizados desde /public/web-config.
 *
 * Kolortec es un cliente de tiendita: los números que muestra son los SUYOS y
 * salen de la cuenta, nunca de una constante en el código. Sin números, no hay
 * WhatsApp en el sitio: no existe un número de respaldo.
 *
 * SÓLO se muestran números VERIFICADOS (decisión del dueño, dic-2026): el back
 * ya manda solamente esos, y acá se descarta cualquier otro por las dudas, así
 * que un número mal tipeado por una cuenta nunca llega a la web pública. Por eso
 * la insignia «verificado» va en todo número que se muestra.
 *
 * Contrato (back `feat/whatsapp-sitio-verificado`):
 *   empresa.telefonos: [{ tipo: 'contacto'|'ventas'|'soporte', numero: '549…', verificado: bool }]
 *   empresa.telefono (string|null) + empresa.telefono_verificado (bool)
 * Un back viejo no manda nada de eso; sólo `whatsapp.{canal}.phone`, y el back
 * lo emite únicamente cuando la conexión está verificada. Orden de prioridad:
 * `empresa.telefonos` > `whatsapp.*` (back viejo) > `empresa.telefono`
 * (sólo si el back declara `telefono_verificado`, o sea que ya es el contrato nuevo).
 *
 * Archivo sin imports a propósito: lo corre `scripts/check-numeros.mjs` en Node.
 */
export const TIPOS_TELEFONO = ['ventas', 'soporte', 'contacto']

const MIN_DIGITOS = 6

const soloDigitos = (valor) => String(valor ?? '').replace(/\D+/g, '')

/** cfg crudo de /public/web-config → [{ tipo, numero }] (sólo verificados) en orden ventas, soporte, contacto. */
export function normalizarTelefonos(cfg) {
  const lista = []
  const agregar = (tipo, numero, verificado) => {
    const digitos = soloDigitos(numero)
    if (verificado !== true || !TIPOS_TELEFONO.includes(tipo) || digitos.length < MIN_DIGITOS) return
    if (lista.some((t) => t.tipo === tipo && t.numero === digitos)) return
    lista.push({ tipo, numero: digitos })
  }

  const empresa = cfg?.empresa && typeof cfg.empresa === 'object' ? cfg.empresa : {}

  if (Array.isArray(empresa.telefonos)) {
    for (const item of empresa.telefonos) agregar(item?.tipo, item?.numero, item?.verificado)
  } else if (cfg?.whatsapp && typeof cfg.whatsapp === 'object') {
    for (const tipo of TIPOS_TELEFONO) agregar(tipo, cfg.whatsapp[tipo]?.phone, true)
  }

  if (lista.length === 0 && !Array.isArray(empresa.telefonos) && 'telefono_verificado' in empresa) {
    agregar('contacto', empresa.telefono, empresa.telefono_verificado)
  }

  return lista.sort((a, b) => TIPOS_TELEFONO.indexOf(a.tipo) - TIPOS_TELEFONO.indexOf(b.tipo))
}

/** El número de un tipo; si falta, el de contacto; si tampoco, null (el enlace no aparece). */
export function telefonoDeTipo(telefonos, tipo) {
  return telefonos.find((t) => t.tipo === tipo) ?? telefonos.find((t) => t.tipo === 'contacto') ?? null
}

/** El número "general" de la cuenta (ícono social, consulta de producto): contacto, si no ventas, si no el primero. */
export function telefonoPrincipal(telefonos) {
  return telefonoDeTipo(telefonos, 'contacto') ?? telefonos[0] ?? null
}

/** Dígitos con código de país (54 9 11 …) → "+54 9 11 XXXX-XXXX". Si no tiene la forma argentina, "+dígitos". */
export function formatearTelefono(digitos) {
  const d = soloDigitos(digitos)
  const m = d.match(/^54(9?)(11|\d{3,4})(\d{3,4})(\d{4})$/)
  return m ? `+54 ${m[1] ? '9 ' : ''}${m[2]} ${m[3]}-${m[4]}` : `+${d}`
}

export const linkWhatsapp = (numero, mensaje) =>
  mensaje ? `https://wa.me/${numero}?text=${encodeURIComponent(mensaje)}` : `https://wa.me/${numero}`
