const day = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short' })
const moment = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' })

/** `YYYY-MM-DD` in the viewer's time zone. */
export const localDate = (date = new Date()) => date.toLocaleDateString('en-CA')

/** Calendar dates have no time zone, so read them as local midnight rather than UTC. */
export const formatDay = (value: string) => day.format(new Date(`${value}T00:00`))
export const formatMoment = (value: string) => moment.format(new Date(value))
