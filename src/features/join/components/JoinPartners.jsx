import { Fragment, useEffect, useState } from 'react'
import { useLanguage } from '../../../shared/i18n/LanguageProvider'
import { useMarqueeFill } from '../../../shared/hooks/useMarqueeFill'
import { anotarLogoRoto, anotarProporcion, useLogoRoto, useProporcion } from '../../../shared/hooks/useLogoMarca'
import { buildMarqueeLoop, marqueeDuration } from '../../../shared/utils/marquee'
import { medirLogo, proporcionNatural } from '../../../shared/utils/marcas-tamano'
import { dominioDeLink } from '../../../shared/utils/marcas-asociadas'

/**
 * Las marcas asociadas de /sumate: una caja con carrusel en pantallas anchas (xl) y una marquesina debajo del
 * formulario en el resto. Las dos reciben `marcas` ya listas (useMarcasAsociadas: las reales de la cuenta, en el
 * orden del panel) y NO dibujan nada si la lista está vacía —ni título suelto ni hueco—. Los logos son PNG/WebP
 * blancos sobre transparente: se ven sobre el fondo oscuro de la caja, con alt = nombre.
 *
 * Los logos se miden como en la portada: medirLogo() (igualado por ÁREA + la `escala` de cada marca, la misma
 * fórmula que la tira de PartnersStrip y la tienda) y la proporción natural compartida entre copias
 * (shared/hooks/useLogoMarca.js). Contextos de medirLogo ya existentes, sin sumar uno nuevo (la fórmula vive en tres
 * copias idénticas): 'tira' (alto base 83, el de la portada) para el logo grande de la caja —que ocupa todo su ancho— y
 * 'tienda' (48) para la marquesina, donde el item mide 88px.
 */

/** Un dominio es UNA sola palabra para el motor de línea: los <wbr> le dan los cortes que sí tiene (los puntos). */
function dominioConCortes(dominio) {
  const partes = String(dominio || '').split('.')
  return partes.map((parte, i) => (
    i === partes.length - 1
      ? parte
      : <Fragment key={`${parte}-${i}`}>{parte}.<wbr /></Fragment>
  ))
}

const INTERVALO_MS = 4200
// Hasta acá hay un punto por marca; con más (57 reales) los puntos se salen de la caja y pasan a un contador.
const MAX_PUNTOS = 10
// Foco visible como el resto del sitio (index.css: .kt-media-*:focus-visible).
const FOCO = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'
// Dentro de la marquesina (overflow:hidden) el contorno va hacia adentro: afuera lo cortaría.
const FOCO_ADENTRO = 'focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-primary'

/**
 * El logo de una marca medido con medirLogo(). Si no hay logo, o la imagen da error (404, archivo borrado), muestra
 * `fallback` (en la marquesina, el nombre; en la caja, nada: el nombre ya está escrito al lado) en vez del ícono roto.
 * `ajuste="columna"`: dentro de una columna angosta el ancho se acota al del contenedor y el alto sigue a la proporción.
 */
function LogoMarca({ marca, contexto, alt, ajuste, envoltorio, className = '', altoMax, fallback = null }) {
  const proporcion = useProporcion(marca.logo)
  const roto = useLogoRoto(marca.logo)
  if (!marca.logo || roto) return fallback
  const { w, h } = medirLogo({ proporcion, escala: marca.escala, contexto })
  const estilo = ajuste === 'columna' && w != null
    ? { width: w, height: 'auto', maxWidth: '100%', maxHeight: altoMax }
    : { width: w ?? 'auto', height: h, maxWidth: ajuste === 'columna' ? '100%' : undefined, maxHeight: altoMax }
  const img = (
    <img
      src={marca.logo}
      alt={alt}
      loading="lazy"
      decoding="async"
      className={`object-contain ${className}`}
      style={estilo}
      onLoad={(e) => {
        const r = proporcionNatural(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)
        if (r) anotarProporcion(marca.logo, r)
      }}
      onError={() => anotarLogoRoto(marca.logo)}
    />
  )
  return envoltorio ? <span aria-hidden={alt === '' ? 'true' : undefined} className={envoltorio}>{img}</span> : img
}

/** `prefers-reduced-motion: reduce` del sistema, siguiendo los cambios. */
function useMovimientoReducido() {
  const [reducido, setReducido] = useState(
    () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const alCambiar = () => setReducido(mq.matches)
    mq.addEventListener('change', alCambiar)
    return () => mq.removeEventListener('change', alCambiar)
  }, [])
  return reducido
}

export function JoinPartnersAside({ marcas }) {
  const { t } = useLanguage()
  const [indice, setIndice] = useState(0)
  const [pausaMouse, setPausaMouse] = useState(false)
  const [pausaFoco, setPausaFoco] = useState(false)
  const reducido = useMovimientoReducido()
  const total = marcas.length
  const pausado = pausaMouse || pausaFoco

  // Un timeout por posición (no un setInterval): cada cambio —del timer, de un punto o de un vecino— reinicia la cuenta,
  // así tocar un punto no deja al timer viejo saltando de inmediato. Pausa con mouse y con foco; sin giro automático
  // con prefers-reduced-motion.
  useEffect(() => {
    if (pausado || reducido || total < 2) return undefined
    const id = setTimeout(() => setIndice((i) => (i + 1) % total), INTERVALO_MS)
    return () => clearTimeout(id)
  }, [pausado, reducido, total, indice])

  if (total === 0) return null

  const tituloRed = t('landing.partners.aria', 'Marcas que trabajan con Kolortec')
  const verMarca = t('join.partnersVer', 'Ver marca')
  const visitarSitio = t('join.partnersVisitar', 'Visitar sitio')
  const actual = indice % total
  const activa = marcas[actual]
  // Con 1 o 2 marcas los «vecinos» serían la misma marca repetida: sólo se dibujan desde 3.
  const conVecinos = total >= 3
  const previo = (actual - 1 + total) % total
  const siguiente = (actual + 1) % total
  const posicion = `${t('join.partnersMarca', 'Marca')} ${actual + 1} ${t('join.partnersDe', 'de')} ${total}: ${activa.name}`

  // El foco sale de la caja entera (no de un control a otro de adentro) → el carrusel retoma.
  const alSalirElFoco = (e) => {
    if (!e.currentTarget.contains(e.relatedTarget)) setPausaFoco(false)
  }

  // Los vecinos son sólo el nombre: un logo en una columna de ~100px quedaba de 13px de alto (un 10:1). El logo grande
  // va arriba, a todo el ancho de la caja, y los vecinos son la navegación de abajo.
  const renderVecino = (m, destino, alinear) => (
    <button
      type="button"
      onClick={() => setIndice(destino)}
      aria-label={`${verMarca}: ${m.name}`}
      className={`min-w-0 text-white/60 transition-colors hover:text-white ${alinear} ${FOCO}`}
    >
      <span className="title-font text-[0.75rem] font-black uppercase leading-[1.1] tracking-[0.14em] break-words">
        {m.name}
      </span>
    </button>
  )

  const cuerpoActiva = (
    <>
      <LogoMarca
        marca={activa}
        contexto="tira"
        alt={activa.name}
        ajuste="columna"
        envoltorio="mb-3 flex h-[112px] w-full items-center justify-center"
        altoMax={112}
        className="transition-transform group-hover:scale-[1.06]"
      />
      <span className="title-font text-[0.92rem] font-black uppercase leading-[1.05] tracking-[0.16em] text-white break-words">
        {activa.name}
      </span>
      {activa.link && (
        <span className="mt-1.5 max-w-full font-mono text-[0.75rem] uppercase leading-[1.3] tracking-normal text-primary [overflow-wrap:anywhere]">
          {dominioConCortes(dominioDeLink(activa.link))}
        </span>
      )}
    </>
  )

  return (
    <aside className="hidden xl:block xl:sticky xl:top-24">
      <div
        className="rounded-[6px] border border-white/15 bg-[#0a0a0a] p-6"
        onMouseEnter={() => setPausaMouse(true)}
        onMouseLeave={() => setPausaMouse(false)}
        onFocus={() => setPausaFoco(true)}
        onBlur={alSalirElFoco}
      >
        <h3 className="title-font mb-6 m-0 text-[0.78rem] font-black uppercase tracking-[0.18em] text-white/70">
          {tituloRed}
        </h3>

        {activa.link ? (
          <a
            key={`partner-slide-${actual}`}
            href={activa.link}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${visitarSitio}: ${activa.name}`}
            className={`kt-partner-slide group flex min-w-0 flex-col items-center text-center ${FOCO}`}
          >
            {cuerpoActiva}
          </a>
        ) : (
          <div
            key={`partner-slide-${actual}`}
            className="kt-partner-slide group flex min-w-0 flex-col items-center text-center"
          >
            {cuerpoActiva}
          </div>
        )}

        {conVecinos && (
          <div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-start gap-3 border-t border-white/10 pt-4">
            {renderVecino(marcas[previo], previo, 'text-left')}
            <span aria-hidden="true" className="self-stretch w-px bg-white/10" />
            {renderVecino(marcas[siguiente], siguiente, 'text-right')}
          </div>
        )}

        {total > 1 && (
          total <= MAX_PUNTOS ? (
            <div className="mt-5 flex items-center justify-center pt-2">
              {marcas.map((m, i) => (
                <button
                  key={`partner-dot-${m.name}-${i}`}
                  type="button"
                  aria-label={m.name}
                  aria-current={i === actual || undefined}
                  onClick={() => setIndice(i)}
                  className={`group grid h-6 w-6 place-items-center rounded-full ${FOCO}`}
                >
                  <span
                    aria-hidden="true"
                    className={`block h-1.5 rounded-full transition-all ${
                      i === actual ? 'w-6 bg-primary' : 'w-1.5 bg-white/20 group-hover:bg-white/40'
                    }`}
                  />
                </button>
              ))}
            </div>
          ) : (
            <p aria-live="polite" className="mt-5 pt-2 text-center font-mono text-[0.75rem] tracking-[0.12em] text-white/60">
              <span aria-hidden="true">{actual + 1} / {total}</span>
              <span className="sr-only">{posicion}</span>
            </p>
          )
        )}
      </div>
    </aside>
  )
}

export function JoinPartnersMarquee({ marcas }) {
  const { t } = useLanguage()
  const total = marcas.length
  // La lista se repite (cantidad PAR) hasta llenar el ancho: con 1, 3 o 57 marcas la tira nunca gira vacía ni se corta.
  const [marqueeRef, repeats] = useMarqueeFill(total, 12)
  const loop = buildMarqueeLoop(marcas, repeats)

  if (total === 0) return null

  const visitarSitio = t('join.partnersVisitar', 'Visitar sitio')
  const tituloRed = t('landing.partners.aria', 'Marcas que trabajan con Kolortec')

  return (
    <div className="kt-reveal mt-auto -mx-6 pt-16 xl:hidden">
      <div
        ref={marqueeRef}
        className="kt-marquee border-y border-primary/[0.18] bg-[#070707]"
        style={{ '--kt-marquee-duration': marqueeDuration(total, 7, 38) }}
        role="group"
        aria-label={tituloRed}
      >
        <div className="kt-marquee-track" style={{ '--kt-marquee-gap': '0px' }}>
          {loop.map((m, i) => {
            const esCopia = i >= total
            const nombre = (
              <span className="title-font text-[1.05rem] uppercase leading-[1] tracking-[0.08em] text-white">{m.name}</span>
            )
            const contenido = (
              <LogoMarca marca={m} contexto="tienda" alt={m.name} fallback={nombre} />
            )
            const clases = `kt-marquee-item inline-flex h-[88px] shrink-0 items-center whitespace-nowrap border-l border-primary/[0.18] px-6 transition sm:px-8`
            return m.link ? (
              <a
                key={`${m.name}-${i}`}
                href={m.link}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={esCopia ? undefined : `${visitarSitio}: ${m.name}`}
                aria-hidden={esCopia || undefined}
                tabIndex={esCopia ? -1 : 0}
                className={`${clases} hover:bg-[var(--panel)] ${FOCO_ADENTRO}`}
              >
                {contenido}
              </a>
            ) : (
              <span key={`${m.name}-${i}`} aria-hidden={esCopia || undefined} className={clases}>
                {contenido}
              </span>
            )
          })}
        </div>
      </div>
    </div>
  )
}
