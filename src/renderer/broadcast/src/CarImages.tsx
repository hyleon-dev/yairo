import type { DirectorCar } from '../../../shared/director'

interface ImageProps {
  car: DirectorCar
  show: boolean
  className?: string
}

// Rendered by iRacing, nothing while the image is missing (LMU, not loaded yet).
export function CarImage({ car, show, className }: ImageProps) {
  return show && car.carImage ? <img className={`bc-car-img ${className ?? ''}`} src={car.carImage} alt="" /> : null
}

export function HelmetImage({ car, show, className }: ImageProps) {
  return show && car.helmetImage ? <img className={`bc-helmet-img ${className ?? ''}`} src={car.helmetImage} alt="" /> : null
}
