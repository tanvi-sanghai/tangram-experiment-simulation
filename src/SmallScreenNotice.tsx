import { useEffect, useState } from 'react'

const QUERY = '(max-width: 700px) and (orientation: portrait)'

/** The board is small on a phone held upright; suggest turning it or using a bigger screen. */
export function SmallScreenNotice() {
  const [small, setSmall] = useState(() => matchMedia(QUERY).matches)
  useEffect(() => {
    const mq = matchMedia(QUERY)
    const on = () => setSmall(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  if (!small) return null
  return (
    <p className="small-screen" role="note">
      The puzzles are small on a phone held upright. Turn it sideways, or use a laptop or tablet.
    </p>
  )
}
