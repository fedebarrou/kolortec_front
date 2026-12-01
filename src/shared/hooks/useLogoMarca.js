import { useSyncExternalStore } from 'react'

/**
 * useLogoMarca — lo que se sabe de cada logo de «Marcas asociadas», COMPARTIDO entre todas las copias que se
 * dibujan de él (la tira de la portada y /sumate, que repiten cada marca varias veces).
 *
 *  · Proporción natural (ancho/alto): el loop de una marquesina sólo es invisible si cada copia mide exactamente lo
 *    mismo que las demás en todo momento. Las copias son loading=lazy: las que están fuera de pantalla no cargan y
 *    se quedaban con otro ancho, y la vuelta del keyframe caía corrida (hasta ~100px). Con la medida en un lugar
 *    común, la primera copia que carga avisa y TODAS toman la medida final en el mismo render.
 *  · Logo roto: si la imagen da error (404, archivo borrado) se anota acá y todas las copias pasan a mostrar el
 *    nombre al mismo tiempo, así tampoco se corre la costura.
 *
 * Antes la proporción vivía dentro de PartnersStrip.jsx; es la misma lógica, movida para que haya UNA sola
 * implementación del patrón. `medirLogo` (marcas-tamano.js) sigue siendo quien decide el tamaño.
 */
const proporciones = new Map()
const rotos = new Set()
const oyentes = new Set()
const suscribir = (fn) => {
  oyentes.add(fn)
  return () => oyentes.delete(fn)
}
const avisar = () => oyentes.forEach((fn) => fn())

export function anotarProporcion(src, r) {
  if (proporciones.get(src) === r) return
  proporciones.set(src, r)
  avisar()
}

export function anotarLogoRoto(src) {
  if (!src || rotos.has(src)) return
  rotos.add(src)
  avisar()
}

export const logoRoto = (src) => rotos.has(src)

/** Sólo para pruebas: deja los dos registros como recién arrancados. */
export function reiniciarLogosMarca() {
  proporciones.clear()
  rotos.clear()
  avisar()
}

export const useProporcion = (src) =>
  useSyncExternalStore(suscribir, () => proporciones.get(src) ?? null, () => proporciones.get(src) ?? null)

export const useLogoRoto = (src) =>
  useSyncExternalStore(suscribir, () => rotos.has(src), () => rotos.has(src))
