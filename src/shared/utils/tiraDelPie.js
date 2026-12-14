/**
 * La tira de fotos del pie está en TODAS las páginas: se muestra un tope de fotos y no la galería
 * entera. Con 200 fotos (que además se duplican para girar) el pie metía 400 imágenes por página.
 */
export const MAX_FOTOS_TIRA = 30

/** Saca las fotos que fallaron al cargar y recorta al tope. Cada entrada es una url o { src, video }. */
export function fotosDeLaTira(galeria, rotas, max = MAX_FOTOS_TIRA) {
  const sanas = (Array.isArray(galeria) ? galeria : []).filter((entrada) => !rotas.has(entrada?.src ?? entrada))
  return sanas.slice(0, max)
}
