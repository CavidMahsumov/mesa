import { Composition } from 'remotion'
import { MesaPromo } from './promo/MesaPromo'
import { FPS, TOTAL_FRAMES } from './promo/timeline'

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="MesaPromo"
      component={MesaPromo}
      durationInFrames={TOTAL_FRAMES}
      fps={FPS}
      width={1080}
      height={1920}
    />
  )
}
