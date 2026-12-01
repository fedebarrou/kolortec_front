import { useCallback, useEffect, useMemo, useState } from 'react'
import { aItemDeGaleria } from '../utils/igMedia'

/**
 * useReelTiles — estado de una tira de publicaciones de Instagram (IgTile).
 *
 *  - `items`: las entradas normalizadas ({ src, video }). Un .mp4 que falló al
 *    cargar (las urls de Instagram vencen) deja de ser video: queda la tapa.
 *  - `activo`: la posición (en el loop) de la ÚNICA publicación que se está
 *    reproduciendo, o null. Una sola a la vez, siempre.
 *  - Con el dedo no hay "sacar el mouse": tocar fuera de una publicación corta
 *    el video.
 *
 * @param {Array<string|{src:string, video?:string|null}>} entradas
 */
export function useReelTiles(entradas) {
  const [vencidos, setVencidos] = useState(() => new Set())
  const marcarVencido = useCallback(
    (url) => setVencidos((prev) => (prev.has(url) ? prev : new Set(prev).add(url))),
    [],
  )
  const items = useMemo(
    () => (entradas ?? [])
      .map(aItemDeGaleria)
      .filter(Boolean)
      .map((item) => (item.video && vencidos.has(item.video) ? { ...item, video: null } : item)),
    [entradas, vencidos],
  )

  const [activo, setActivo] = useState(null)
  const desactivar = useCallback((idx) => setActivo((prev) => (prev === idx ? null : prev)), [])

  useEffect(() => {
    if (activo === null) return undefined
    const alTocarAfuera = (e) => {
      if (!e.target.closest?.('[data-ig-tile]')) setActivo(null)
    }
    document.addEventListener('pointerdown', alTocarAfuera)
    return () => document.removeEventListener('pointerdown', alTocarAfuera)
  }, [activo])

  return { items, activo, setActivo, desactivar, marcarVencido }
}
