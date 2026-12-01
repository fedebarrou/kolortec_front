/**
 * AuthContext.jsx — Session hydration + auth state for Kolortec storefront.
 *
 * Strategy:
 *  - On mount, calls GET /public/me (via getSession) to hydrate from the httpOnly
 *    session cookie. This covers both OTP and Google OAuth flows because the cookie
 *    is set by the API before the storefront renders.
 *  - `loading` is true only during the initial hydration; it never blocks rendering.
 *  - After OTP verify, callers can call `setUser(data.user)` directly for instant UX
 *    without waiting for a /me round-trip.
 *  - `logout` calls POST /public/logout then clears local user state.
 */

import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { getSession, haySesionAnotada, logout as apiLogout, renovarSesion } from '../services/contentService'
import { olvidarSesionCacheada } from '../services/downloadService'
import { olvidarCodigoPedido } from '../utils/loginMemoria'

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

const AuthContext = createContext(null)

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  /**
   * refreshSession — calls /public/me and updates user state.
   * Errors are swallowed; result is null on failure.
   */
  const refreshSession = useCallback(async () => {
    try {
      const data = await getSession()
      setUser(data ?? null)
    } catch {
      setUser(null)
    }
  }, [])

  /**
   * logout — invalidates the server session cookie and clears local state.
   */
  const logout = useCallback(async () => {
    await apiLogout()
    // Las páginas de descargas guardan su propia lectura de /me: si no se borra, después de cerrar
    // sesión siguen creyendo que hay sesión y mandan al archivo sin pedir ingreso (joan REG-006).
    olvidarSesionCacheada()
    // Y el mail de un pedido de código a medio hacer: el próximo que use esta pestaña no tiene por qué verlo.
    olvidarCodigoPedido()
    setUser(null)
  }, [])

  // Hydrate on mount — one call per page load.
  useEffect(() => {
    // Clean up the #auth_payload hash that Google OAuth may leave in the URL,
    // without parsing it (hydration comes from /me).
    if (window.location.hash.startsWith('#auth_payload')) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
    }

    // Misma hidratación que refreshSession, inline: así el efecto sólo setea estado
    // desde callbacks de la promesa (no sincrónicamente dentro del cuerpo).
    getSession()
      .then((data) => setUser(data ?? null), () => setUser(null))
      .finally(() => setLoading(false))
  }, [])

  // Con sesión abierta, las cookies se mantienen frescas: el token de acceso dura
  // 15 minutos y una descarga protegida es un link directo al backend (pestaña
  // nueva), que no pasa por el reintento de contentService. Se renueva al
  // arrancar si hace falta, cada 10 minutos y al volver a la pestaña (el
  // navegador frena los relojes de las pestañas de fondo). Con varias pestañas
  // renueva una sola: ver renovarSesion.
  const hayUsuario = !!user
  useEffect(() => {
    if (!hayUsuario) return undefined
    let vivo = true
    const mantener = async () => {
      if (document.visibilityState !== 'visible') return
      const fresca = await renovarSesion({ siMasViejaQueMs: 9 * 60 * 1000 })
      // No se pudo renovar. Sólo se da la sesión por terminada si el BACKEND dijo que no hay con qué
      // renovar (401 → se borra la marca). Un corte de red o un 5xx —típico al despertar la notebook—
      // no desloguea a nadie: la sesión sigue siendo válida y se reintenta en la próxima vuelta
      // (joan REG-004: antes /me fallaba por la misma red, quedaba sin usuario y no se reintentaba más).
      if (!fresca && vivo && !haySesionAnotada()) refreshSession()
    }
    mantener()
    const reloj = window.setInterval(mantener, 10 * 60 * 1000)
    document.addEventListener('visibilitychange', mantener)
    return () => {
      vivo = false
      window.clearInterval(reloj)
      document.removeEventListener('visibilitychange', mantener)
    }
  }, [hayUsuario, refreshSession])

  return (
    <AuthContext.Provider value={{ user, loading, setUser, refreshSession, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

/**
 * useAuth() — access auth state and methods anywhere inside <AuthProvider>.
 * Returns { user, loading, setUser, refreshSession, logout }.
 */
// eslint-disable-next-line react-refresh/only-export-components -- el hook vive junto al Context que lee; separarlo obligaría a re-exportar y tocar los importadores (FooterSection/HeaderSection/ProductReviews/LoginNudge). Sólo afecta al Fast Refresh en dev.
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>')
  }
  return ctx
}
