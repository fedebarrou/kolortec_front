import { useEffect, useMemo, useRef, useState } from 'react'
import { useLanguage } from '../../../shared/i18n/LanguageProvider'
import { buildMarqueeLoop, marqueeDuration } from '../../../shared/utils/marquee'
import { useMarqueeFill } from '../../../shared/hooks/useMarqueeFill'
import { medirLogo, proporcionNatural } from '../../../shared/utils/marcas-tamano'
import { decidirNombreMarca } from '../../../shared/utils/marcas-nombre'
import { enlaceSeguro } from '../../../shared/utils/marcas-asociadas'
import { anotarLogoRoto, anotarProporcion, useLogoRoto, useProporcion } from '../../../shared/hooks/useLogoMarca'

/**
 * PartnersStrip — la tira de marcas que trabajan con Kolortec.
 *
 * Vive en la HOME, pegada a "Querés formar parte": los dos dicen lo mismo
 * —sumate / mirá con quiénes ya trabajamos— y juntos cierran el bloque negro.
 * Estuvo en el footer, que es global y la repetía en todas las páginas.
 * Lleva su PROPIO fondo negro: vive sobre la foto del cierre y tiene que leerse
 * como parte del mismo bloque negro que Sumate, no como una capa aparte. Va en el
 * markup y no en una regla descendiente de index.css a propósito — el fondo es
 * parte de lo que este componente es ahora, no algo que le presta el contenedor.
 *
 * De paso se arregló algo que estaba roto desde siempre: el mapper de la API
 * (contentService.mapMarcasToClientLogos) devuelve `{ name, logo, link }`, pero
 * el JSX sólo dibujaba `logo.shapes` — un campo que la API NUNCA manda: sólo
 * existe en la data demo de landingData.js. Con marcas reales cargadas se veía
 * un <svg> VACÍO más el nombre en texto. Ahora la imagen manda, las shapes son
 * el fallback de la demo, y si no hay ninguna de las dos queda sólo el nombre.
 */
function renderShape(shape, index) {
  const { type, ...attrs } = shape
  switch (type) {
    case 'circle':
      return <circle key={index} {...attrs} />
    case 'rect':
      return <rect key={index} {...attrs} />
    case 'path':
      return <path key={index} {...attrs} />
    default:
      return null
  }
}

// La proporción natural ya medida por logo vive en shared/hooks/useLogoMarca.js: la comparten todas las copias de la tira
// (el loop sólo es invisible si cada copia mide lo mismo que las demás) y también /sumate.

/**
 * El logo ya no mide un alto fijo: se iguala por ÁREA con medirLogo() (la misma
 * fórmula que la tienda de tiendita, src/shared/utils/marcas-tamano.js) y se retoca
 * con la `escala` de cada marca (0,70–1,40, por defecto 1). Hasta que la imagen
 * carga no se conoce la proporción: se pinta a la altura base (83 × escala) y al
 * cargar toma su medida final.
 */
function Mark({ logo, alt = '', cargarYa = false }) {
  const src = logo.logo
  const proporcion = useProporcion(src)
  if (src) {
    const { w, h } = medirLogo({ proporcion, escala: logo.escala, contexto: 'tira' })
    return (
      <img
        className="kt-clientlogo-img"
        src={src}
        alt={alt}
        loading={cargarYa ? 'eager' : 'lazy'}
        decoding="async"
        style={{ width: w ?? 'auto', height: h }}
        onLoad={(e) => {
          const r = proporcionNatural(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)
          if (r) anotarProporcion(src, r)
        }}
        onError={() => anotarLogoRoto(src)}
      />
    )
  }
  if (logo.shapes?.length) {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className="kt-clientlogo-mark">
        {logo.shapes.map(renderShape)}
      </svg>
    )
  }
  return null
}

/**
 * Un item de la tira. Las copias (todo lo que viene después del set base) siguen siendo un LINK —con la tira
 * repetida son la mayor parte de lo que se ve girando: dejarlas muertas al click era peor—, pero salen del orden
 * de tabulación y se marcan aria-hidden para no leerse N veces.
 *
 * «Nombre de la marca» (section_card_styles.marcas.name_position, panel de Mi web):
 *   'no'     → sólo el logo; el nombre pasa a ser el alt del logo + el title/aria-label del link
 *   'abajo'  → columna, el nombre chico debajo (mockup 2026-10-20, opción C)
 *   'derecha' o sin valor → como siempre (nombre a la derecha del logo)
 * Una marca SIN logo ni shapes no tiene otra cosa que mostrar: conserva su nombre aunque sea 'no'. La decisión vive
 * en shared/utils/marcas-nombre.js (pura, probada por scripts/check-marcas-nombre.mjs).
 *
 * Logo que dio error (404, archivo borrado): se anota en el registro compartido y todas sus copias pasan a tratarse
 * como una marca sin logo —queda el nombre, nunca el ícono de imagen rota— (REG-003; antes sólo lo hacía /sumate).
 */
function ItemMarca({ marca, duplicado, cargarYa }) {
  const roto = useLogoRoto(marca.logo)
  const logo = roto ? { ...marca, logo: null } : marca
  const { mostrarNombre, itemClass, alt, title, ariaLabel } = decidirNombreMarca(logo)
  // Sólo http(s) y sin usuario/clave en la URL: el link lo escribe quien carga la marca en el panel.
  const href = enlaceSeguro(logo.link)
  const contenido = (
    <>
      <Mark logo={logo} alt={alt} cargarYa={cargarYa} />
      {mostrarNombre && <span>{logo.name}</span>}
    </>
  )
  return href ? (
    <a
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      className={itemClass}
      title={title}
      aria-label={ariaLabel}
      aria-hidden={duplicado ? 'true' : undefined}
      tabIndex={duplicado ? -1 : undefined}
    >
      {contenido}
    </a>
  ) : (
    <span className={itemClass} title={title} aria-hidden={duplicado ? 'true' : undefined}>
      {contenido}
    </span>
  )
}

function PartnersStrip({ logos }) {
  const { t } = useLanguage()
  const clientLogos = useMemo(() => (Array.isArray(logos) ? logos : []), [logos])
  // La lista se REPITE hasta llenar la tira (par de veces: el keyframe desplaza
  // -50% y la segunda mitad tiene que ser idéntica a la primera para que la
  // costura no se vea; lo prueba scripts/check-tira-marcas-navegador.mjs). Duplicarla una sola vez alcanzaba con muchas marcas, pero
  // con 3 o 4 cargadas el track medía menos que la pantalla y la tira giraba medio
  // vacía. De última las marcas se repiten, que es lo que se espera de un carrusel
  // de logos. Las copias son decorativas (aria-hidden): no se leen N veces.
  const [marqueeRef, repeats] = useMarqueeFill(clientLogos.length, 16)
  const loop = useMemo(() => buildMarqueeLoop(clientLogos, repeats), [clientLogos, repeats])
  // Velocidad constante en px/s: la duración fija de 52s hacía que la tira fuera
  // más rápida cuantas más marcas hubiera cargadas.
  const duration = marqueeDuration(clientLogos.length, 7, 38)

  // Los logos se piden TODOS JUNTOS cuando la tira está por entrar en pantalla, no de a uno al asomarse.
  // Un logo sin cargar no tiene ancho (no se conoce su proporción); con `loading="lazy"` cada uno cargaba recién al
  // llegar al borde y aparecía de golpe —hasta 250px— empujando a los vecinos que ya se veían: «saltos de los
  // elementos» (Fedev, 13-nov-2026; medido cuadro a cuadro contra las 43 marcas reales). Con la tira todavía a
  // ~1500px de la pantalla se cargan todos, y cuando se la ve ya tienen su medida final.
  // No se piden al abrir la página: la tira está al fondo de la home y serían decenas de imágenes compitiendo con el
  // hero. Sin IntersectionObserver (navegador viejo, pre-render) se cargan de entrada.
  const seccionRef = useRef(null)
  const [cerca, setCerca] = useState(() => typeof IntersectionObserver === 'undefined')
  const hayMarcas = clientLogos.length > 0
  useEffect(() => {
    const el = seccionRef.current
    if (!el || cerca) return undefined
    const io = new IntersectionObserver(
      (entradas) => {
        if (entradas.some((e) => e.isIntersecting)) setCerca(true)
      },
      { rootMargin: '1500px 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [cerca, hayMarcas])

  // Teclado: el set base (el único tabulable) puede estar fuera de la ventana de la tira mientras gira. Al enfocar un
  // link con el teclado se frena el giro y se lleva ESE item al centro; al salir el foco de la tira vuelve a girar.
  // Con el mouse (:focus-visible no aplica) no se mueve nada.
  const alEnfocar = (e) => {
    const item = e.target.closest?.('a')
    const pista = e.currentTarget.querySelector('.kt-marquee-track')
    if (!item || !pista || !item.matches(':focus-visible')) return
    // El navegador ya desplazó el contenedor (overflow:hidden) para mostrar el link: se anula, o se suma al traslado.
    e.currentTarget.scrollLeft = 0
    const dentro = item.getBoundingClientRect().left - pista.getBoundingClientRect().left
    const x = Math.max(0, dentro - (e.currentTarget.clientWidth - item.offsetWidth) / 2)
    pista.style.animation = 'none'
    pista.style.transform = `translateX(${-x}px)`
  }
  const alDesenfocar = (e) => {
    if (e.currentTarget.contains(e.relatedTarget)) return
    const pista = e.currentTarget.querySelector('.kt-marquee-track')
    if (!pista) return
    e.currentTarget.scrollLeft = 0
    pista.style.animation = ''
    pista.style.transform = ''
  }

  if (!hayMarcas) return null

  return (
    <section
      ref={seccionRef}
      data-logos={cerca ? 'cargando-todos' : 'en-espera'}
      className="kt-partners-strip w-full bg-[#050505] px-6 pb-[clamp(56px,7vw,96px)] lg:px-40"
      aria-label={t('landing.partners.aria', 'Marcas que trabajan con Kolortec')}
    >
      <div ref={marqueeRef} className="kt-marquee kt-marquee-reverse" style={{ '--kt-marquee-duration': duration }} onFocus={alEnfocar} onBlur={alDesenfocar}>
        <div className="kt-marquee-track">
          {loop.map((marca, index) => (
            // Copia = todo lo que viene después del set base (ver ItemMarca).
            <ItemMarca key={`${marca.name}-${index}`} marca={marca} duplicado={index >= clientLogos.length} cargarYa={cerca} />
          ))}
        </div>
      </div>
    </section>
  )
}

export default PartnersStrip
