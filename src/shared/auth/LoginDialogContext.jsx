import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import LoginDialog from '../components/LoginDialog'

/**
 * EL diálogo de ingreso del sitio: uno solo, montado acá. Cualquier componente lo abre con
 * `const { abrirLogin } = useLoginDialog()` — el botón del encabezado, el pie, el aviso
 * flotante, las reseñas, Mis datos, una descarga que pide sesión.
 *
 * `abrirLogin({ titulo, texto, alCerrar })`:
 *   · `titulo` / `texto` cuentan por qué se pide entrar (sin ellos, el genérico);
 *   · `alCerrar` se llama cuando el diálogo se cierra, por la razón que sea (entró, Escape,
 *     click afuera): lo usa quien lleva su propio estado de «hay una descarga esperando».
 * Si ya está abierto, abrirlo de nuevo CAMBIA lo que dice: nunca hay dos.
 */
const LoginDialogContext = createContext(null)

/** El aviso de cierre corre UNA vez, aunque React repita el cálculo del estado (lo hace en desarrollo). */
function unaVez(fn) {
  let hecho = false
  return () => {
    if (hecho) return
    hecho = true
    fn()
  }
}

export function LoginDialogProvider({ children }) {
  const [estado, setEstado] = useState(null) // null = cerrado; { titulo?, texto?, alCerrar? } = abierto

  const abrirLogin = useCallback((opciones) => {
    // Un onClick pasa el evento como primer argumento: sólo se leen las claves propias.
    const o = opciones && typeof opciones === 'object' && !('nativeEvent' in opciones) ? opciones : {}
    const nuevo = {
      titulo: typeof o.titulo === 'string' ? o.titulo : undefined,
      texto: o.texto ?? undefined,
      alCerrar: typeof o.alCerrar === 'function' ? unaVez(o.alCerrar) : undefined,
    }
    setEstado((anterior) => {
      // Abrirlo estando abierto REEMPLAZA lo que dice. Quien lo había abierto antes tiene que enterarse de
      // que el suyo ya no está: si no, su página se queda creyendo que sigue abierto y su botón no lo vuelve
      // a abrir (joan REG-007: el candado de una descarga quedaba muerto hasta recargar).
      if (anterior?.alCerrar) queueMicrotask(anterior.alCerrar)
      return nuevo
    })
  }, [])

  const cerrarLogin = useCallback(() => {
    setEstado((actual) => {
      // El aviso sale DESPUÉS de este render: avisar adentro del setState ensuciaría otro componente a mitad de un render.
      if (actual?.alCerrar) queueMicrotask(actual.alCerrar)
      return null
    })
  }, [])

  const valor = useMemo(() => ({ abrirLogin, cerrarLogin, abierto: estado !== null }), [abrirLogin, cerrarLogin, estado])

  return (
    <LoginDialogContext.Provider value={valor}>
      {children}
      <LoginDialog isOpen={estado !== null} onClose={cerrarLogin} titulo={estado?.titulo} texto={estado?.texto} />
    </LoginDialogContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components -- el hook vive junto al Context que lee, igual que useAuth en AuthContext.jsx.
export function useLoginDialog() {
  const ctx = useContext(LoginDialogContext)
  if (!ctx) throw new Error('useLoginDialog must be used inside <LoginDialogProvider>')
  return ctx
}
