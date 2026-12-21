import { useEffect, useState } from 'react'
import { getTelefonosCuenta } from '../services/contentService'

/**
 * Los números de WhatsApp de la cuenta: [{ tipo, numero, verificado }].
 *
 * [] mientras la config no llegó, y [] si la cuenta no tiene números, el back
 * es viejo o la API falló: en todos esos casos el sitio no muestra WhatsApp.
 * Va por el path cacheado de /public/web-config, no cuesta una request extra.
 */
export function useTelefonosCuenta() {
  const [telefonos, setTelefonos] = useState([])
  useEffect(() => {
    let vivo = true
    getTelefonosCuenta()
      .then((lista) => { if (vivo) setTelefonos(lista) })
      .catch(() => { /* sin config → sin WhatsApp: no hay respaldo a dónde caer */ })
    return () => { vivo = false }
  }, [])
  return telefonos
}
