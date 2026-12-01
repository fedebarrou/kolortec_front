import { useMemo, useState } from 'react'
import IgTile from '../../../shared/components/IgTile'
import ImageLightbox from '../../../shared/components/ImageLightbox'
import { useLanguage } from '../../../shared/i18n/LanguageProvider'
import { SOCIAL_LINKS } from '../../../shared/components/SocialLinks'
import { buildMarqueeLoop, marqueeDuration } from '../../../shared/utils/marquee'
import { useMarqueeFill } from '../../../shared/hooks/useMarqueeFill'
import { useReelTiles } from '../../../shared/hooks/useReelTiles'

const INSTAGRAM = SOCIAL_LINKS.find((s) => s.key === 'instagram')

function InstagramSection({ gallery }) {
  const { t } = useLanguage()
  const followText = t(
    'landing.instagram.followText',
    'Follow {handle} on Instagram and never miss a story again!',
  )
  const handle = t('landing.instagram.handle', '@kolortec')
  const [followBefore, followAfter = ''] = followText.split('{handle}')

  const [lightboxIndex, setLightboxIndex] = useState(-1)
  // El carrusel se muestra SOLO si hay un Instagram REAL conectado al tenant (no galería).
  // `items` trae el .mp4 de los reels; si no vino, las fotos sueltas de `images`.
  // Un .mp4 que falló al cargar (url vencida) deja de ser video: queda la tapa.
  // La reproducción (una sola a la vez, hover o toque) vive en useReelTiles.
  const { items, activo, setActivo, desactivar, marcarVencido } = useReelTiles(
    gallery.items?.length ? gallery.items : gallery.images,
  )
  const showCarousel = !!gallery.connected && items.length > 0
  // Repetido hasta llenar la tira (ver marquee.js): con pocas fotos de IG el track
  // medía menos que la pantalla y se veía el hueco girando.
  const [marqueeRef, repeats] = useMarqueeFill(showCarousel ? items.length : 0, 14)
  const loopImages = useMemo(
    () => (showCarousel ? buildMarqueeLoop(items, repeats) : []),
    [showCarousel, items, repeats],
  )
  const igDuration = marqueeDuration(items.length, 8, 44)

  return (
    <section className="px-6 pt-[clamp(40px,6vw,72px)] pb-[clamp(84px,11vw,128px)] lg:px-40 kt-section-reveal" style={{ '--reveal-delay': '80ms' }}>
      <div>
        <div className="kt-landing-reveal-item mb-9 flex flex-col items-center gap-4 text-center sm:mb-12">
          <a
            href={INSTAGRAM?.href ?? '#'}
            target="_blank"
            rel="noreferrer"
            aria-label="Instagram"
            className="transition hover:opacity-75"
          >
            {/* Isotipo + «Instagram» en blanco (pedido del cliente, 30-nov-2026):
                el fondo es negro y el logo a color no se leía. */}
            <img
              src="/assets/instagram-logo-blanco.png"
              alt="Instagram"
              width="586"
              height="168"
              className="block h-[clamp(40px,4.4vw,56px)] w-auto"
            />
          </a>
          <p className="m-0 max-w-[60ch] text-[clamp(0.95rem,1.6vw,1.15rem)] leading-[1.45] text-[#cfd2d8]">
            {followBefore}
            <a
              href={INSTAGRAM?.href ?? '#'}
              target="_blank"
              rel="noreferrer"
              className="text-primary underline decoration-2 underline-offset-[6px] transition hover:opacity-80"
            >
              {handle}
            </a>
            {followAfter}
          </p>
        </div>

        {showCarousel ? (
        <div ref={marqueeRef} className="kt-marquee" data-reproduciendo={activo !== null ? 'true' : undefined} style={{ '--kt-marquee-duration': igDuration }}>
          <div className="kt-marquee-track">
            {loopImages.map((item, index) => (
              <IgTile
                key={`${item.src}-${index}`}
                item={item}
                className="kt-marquee-item-portrait"
                imgClassName="transition duration-300 group-hover:scale-105"
                activo={activo === index}
                pausado={lightboxIndex >= 0}
                onActivar={() => setActivo(index)}
                onDesactivar={() => desactivar(index)}
                alt={t('a11y.instagramAlt', 'Kolortec en Instagram')}
                ariaLabel={`Abrir ${item.video ? 'video' : 'imagen'} ${(index % items.length) + 1} de Instagram`}
                onOpen={() => setLightboxIndex(index % items.length)}
                onVideoVencido={marcarVencido}
              />
            ))}
          </div>
        </div>
        ) : null}
      </div>
      <ImageLightbox
        images={items}
        initialIndex={lightboxIndex < 0 ? 0 : lightboxIndex}
        isOpen={lightboxIndex >= 0}
        onClose={() => setLightboxIndex(-1)}
        label="Instagram"
      />
    </section>
  )
}

export default InstagramSection
