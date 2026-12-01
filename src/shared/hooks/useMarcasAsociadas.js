import { useEffect, useState } from 'react'
import { getMarcasAsociadas } from '../services/contentService'
import { marcasMostrables } from '../utils/marcas-asociadas'

/**
 * useMarcasAsociadas — las marcas asociadas REALES de la cuenta, para /sumate.
 * Arranca VACÍO (nunca datos de ejemplo) y queda vacío si la cuenta no tiene marcas o la API falla:
 * quien lo usa oculta el bloque entero con `marcas.length === 0`.
 */
export function useMarcasAsociadas() {
  const [marcas, setMarcas] = useState([])
  const [cargando, setCargando] = useState(true)

  useEffect(() => {
    let vivo = true
    getMarcasAsociadas()
      .then((lista) => { if (vivo) setMarcas(marcasMostrables(lista)) })
      .catch(() => { if (vivo) setMarcas([]) })
      .finally(() => { if (vivo) setCargando(false) })
    return () => { vivo = false }
  }, [])

  return { marcas, cargando }
}
