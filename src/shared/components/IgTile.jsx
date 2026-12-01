import { useEffect, useRef, useState } from 'react'

// true  → los reels se reproducen SOLOS mientras están a la vista y se cortan
//         al salir de pantalla (prueba pedida por Fedev, 1-dic-2026).
// false → sólo al apoyar el mouse / primer toque (lo de antes).
const AUTOPLAY_A_LA_VISTA = true

/**
 * Una publicación de Instagram en una tira (.kt-marquee): la usan la sección
 * Instagram de la home y la galería del pie.
 *
 * Si es un reel con .mp4:
 *  - muestra la insignia de play abajo a la derecha;
 *  - con MOUSE se reproduce (sin sonido) al apoyarlo y el click abre el
 *    reproductor con controles y sonido;
 *  - con el DEDO el primer toque lo reproduce ahí mismo y el segundo abre el
 *    reproductor. Tocar afuera lo corta (ver useReelTiles).
 *
 * Con AUTOPLAY_A_LA_VISTA el reel se reproduce solo, sin sonido, mientras la
 * publicación está en pantalla, y el click/toque abre el reproductor grande.
 *
 * En los dos modos el <video> EXISTE sólo mientras se reproduce: fuera de
 * pantalla (o con el reproductor grande abierto, o con la pestaña oculta) se
 * desmonta, que es lo que corta la descarga y libera memoria. Con la tira
 * repetida para llenar la pantalla, montarlos todos serían decenas de videos
 * descargando y decodificando a la vez.
 */
function IgTile({
  item,
  alt,
  ariaLabel,
  className = '',
  imgClassName = '',
  activo,
  pausado = false,
  onActivar,
  onDesactivar,
  onOpen,
  onVideoVencido,
  onImgError,
}) {
  const esVideo = !!item.video
  // Cómo arrancó el gesto que termina en click: si fue con el dedo y si la
  // publicación ya estaba reproduciendo ANTES de tocarla. Se anota en el
  // pointerdown porque en Android el foco llega antes que el click y para
  // entonces `activo` ya cambió.
  const gesto = useRef(null)
  const boton = useRef(null)
  const [aLaVista, setALaVista] = useState(false)
  const [quieto] = useState(
    () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  )

  useEffect(() => {
    if (!AUTOPLAY_A_LA_VISTA || !esVideo || quieto) return undefined
    const el = boton.current
    if (!el || typeof IntersectionObserver === 'undefined') return undefined
    // Dos mitades, porque la tira se mueve con una animación CSS:
    //  - VERTICAL (el scroll de la página): IntersectionObserver, con margen
    //    horizontal enorme para que sólo mire arriba/abajo.
    //  - HORIZONTAL (el giro de la tira): se mide a mano cada 300 ms, y sólo
    //    mientras la tira está a la altura de la pantalla. Es un cinturón: el
    //    giro lo hace el compositor y no está garantizado que el observer avise
    //    a tiempo de un movimiento que no pasa por el hilo principal.
    //  El observer además recorta contra la caja de la tira (overflow hidden):
    //  una publicación tapada por el margen de la sección no cuenta como visible.
    let aLaAltura = false
    let reloj = null
    const medir = () => {
      const r = el.getBoundingClientRect()
      const ancho = Math.min(r.right, window.innerWidth) - Math.max(r.left, 0)
      setALaVista(aLaAltura && document.visibilityState === 'visible' && ancho >= r.width * 0.35)
    }
    const decidir = () => {
      const activo = aLaAltura && document.visibilityState === 'visible'
      if (activo && reloj === null) reloj = window.setInterval(medir, 300)
      if (!activo && reloj !== null) { window.clearInterval(reloj); reloj = null }
      medir()
    }
    const io = new IntersectionObserver(
      ([e]) => { aLaAltura = e.isIntersecting; decidir() },
      { threshold: 0.35, rootMargin: '0px 100000px' },
    )
    io.observe(el)
    document.addEventListener('visibilitychange', decidir)
    return () => {
      io.disconnect()
      document.removeEventListener('visibilitychange', decidir)
      if (reloj !== null) window.clearInterval(reloj)
      setALaVista(false)
    }
  }, [esVideo, quieto])

  const reproduciendo = esVideo && (AUTOPLAY_A_LA_VISTA ? aLaVista && !pausado : activo)

  const puedeInline = () => !AUTOPLAY_A_LA_VISTA && esVideo && !quieto

  const prender = () => { if (puedeInline()) onActivar() }

  const alClick = () => {
    const g = gesto.current
    gesto.current = null
    if (g?.tactil && !g.yaActivo && puedeInline()) {
      onActivar()
      return
    }
    // Al abrir el reproductor grande se corta el de la tira: si no, quedan dos
    // videos del mismo reel corriendo, uno atrás del otro.
    onDesactivar()
    onOpen()
  }

  return (
    <button
      ref={boton}
      type="button"
      className={`kt-marquee-item group relative m-0 cursor-pointer overflow-hidden border-0 bg-transparent p-0 ${className}`}
      onPointerDown={(e) => { gesto.current = { tactil: e.pointerType !== 'mouse', yaActivo: activo } }}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') prender() }}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse') onDesactivar() }}
      onFocus={prender}
      onBlur={onDesactivar}
      onClick={alClick}
      aria-label={ariaLabel}
      data-ig-tile=""
      data-ig-video={esVideo ? 'true' : undefined}
    >
      <img
        className={`h-full w-full object-cover ${imgClassName}`}
        src={item.src}
        alt={alt}
        loading="lazy"
        decoding="async"
        onError={onImgError}
      />
      {reproduciendo ? (
        <video
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          src={item.video}
          poster={item.src}
          autoPlay
          muted
          loop
          playsInline
          // Las urls del CDN de Instagram vencen: si el .mp4 ya no responde, la
          // publicación vuelve a ser la foto de tapa en vez de un cuadro negro —
          // en la tira y también en el reproductor (por eso se avisa para arriba).
          onError={() => onVideoVencido?.(item.video)}
        />
      ) : null}
      {esVideo ? (
        <span
          aria-hidden="true"
          data-ig-play=""
          className={`pointer-events-none absolute bottom-3 right-3 inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white transition-opacity duration-200 ${reproduciendo ? 'opacity-0' : 'opacity-100'}`}
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current"><path d="M8 5v14l11-7z" /></svg>
        </span>
      ) : null}
    </button>
  )
}

export default IgTile
