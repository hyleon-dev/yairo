import type { DirectorCar } from '../../../shared/director'

export function CarLabel({ car }: { car: DirectorCar | undefined }) {
  return (
    <span className="director-car-label" style={{ borderLeftColor: car?.classColorHex }}>
      P{car?.classPosition || car?.position || '–'} {car?.code ?? '???'} <small>{car?.name}</small>
    </span>
  )
}
