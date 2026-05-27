import { useEffect } from 'react'
import { useMap } from 'react-leaflet'

/**
 * Enables scroll-wheel zoom when the mouse is over the map,
 * and disables it when the mouse leaves so the page scrolls normally.
 */
export function ScrollZoomHandler() {
  const map = useMap()

  useEffect(() => {
    map.scrollWheelZoom.disable()

    const container = map.getContainer()

    const onEnter = () => map.scrollWheelZoom.enable()
    const onLeave = () => map.scrollWheelZoom.disable()

    container.addEventListener('mouseenter', onEnter)
    container.addEventListener('mouseleave', onLeave)

    return () => {
      container.removeEventListener('mouseenter', onEnter)
      container.removeEventListener('mouseleave', onLeave)
      map.scrollWheelZoom.disable()
    }
  }, [map])

  return null
}
