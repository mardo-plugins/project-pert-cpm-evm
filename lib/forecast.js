// Near zero, integrate exp(-x²/2) by its power series. For tails use
// Laplace's continued fraction for the Mills ratio to avoid cancellation.
export function normalCDF(z) {
  if (Number.isNaN(z)) throw new Error("Invalid standard score")
  const x = Math.abs(z)
  if (x > 39) return z > 0 ? 1 : 0
  if (x < 1.5) {
    let sum = z, term = z
    for (let n = 1; n <= 24; n++) {
      term *= -0.5 * z * z / n
      sum += term / (2 * n + 1)
    }
    return 0.5 + sum / Math.sqrt(2 * Math.PI)
  }
  let denominator = x
  for (let n = 200; n > 0; --n) denominator = x + n / denominator
  const tail = Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI) / denominator
  return z < 0 ? tail : 1 - tail
}

function dateAt(start, days) {
  const origin = new Date(start + "T00:00:00Z")
  if (!Number.isFinite(origin.getTime()) || origin.toISOString().slice(0, 10) !== start)
    throw new Error("Use a valid YYYY-MM-DD start date")
  const finish = new Date(origin.getTime() + Math.round(days * 86400000))
  if (!Number.isFinite(finish.getTime())) throw new Error("Completion date out of range")
  return finish.toISOString()
}

export function forecast(plan, deadline, start) {
  if (deadline != null && (!Number.isFinite(deadline) || deadline < 0))
    throw new Error("Deadline must be nonnegative")
  const {sigma, riskPath} = plan.graph
  const mean = plan.projectDuration
  // A tied path other than riskPath may set the rounded project finish.
  const roundoff = Number.EPSILON * mean * ((plan.activities?.length ?? riskPath?.length ?? 1) - 1)
  const probability = deadline == null ? null : sigma === 0 ?
    Number(mean - deadline <= roundoff) : normalCDF((deadline - mean) / sigma)
  const dates = [[50, 0], [80, 0.8416212335729143], [90, 1.2815515655446004],
    [95, 1.6448536269514722]].map(([confidence, z]) => {
    const days = mean + z * sigma
    if (!Number.isFinite(days)) throw new Error("Forecast duration overflow")
    return {confidence, days, date: start ? dateAt(start, days) : null}
  })
  return {mean, sigma, riskPath, deadline, probability, dates}
}

function finite(value) {
  return Number.isFinite(value) ? value : null
}

function divide(n, d) {
  return d > 0 && Number.isFinite(d) ? finite(n / d) : null
}

export function earnedValue(bac, data) {
  if (!(bac > 0 && Number.isFinite(bac))) throw new Error("BAC must be positive")
  if (!data.length) throw new Error("Provide PV, EV and AC for at least one period")
  let planned = false, latest = null
  const labels = new Set()
  const rows = data.map(({period, pv, ev, ac}, index) => {
    const label = String(period ?? index + 1)
    if (!label || labels.has(label)) throw new Error("Duplicate or empty period " + label)
    labels.add(label)
    if (!Number.isFinite(pv) || pv < 0 || pv > bac) throw new Error("PV outside BAC at " + label)
    if (ev == null && ac == null) {
      planned = true
      return {period: label, pv, ev: null, ac: null}
    }
    if (planned || ![ev, ac].every(Number.isFinite) || ev < 0 || ev > bac || ac < 0)
      throw new Error("Invalid EV or AC at " + label + ". Planned rows go last.")
    const cpi = divide(ev, ac), spi = divide(ev, pv), remaining = bac - ev
    // At completion the final cost is known, even when CPI or SPI is unavailable.
    const eac = remaining === 0 ? ac : divide(bac, cpi)
    const factor = cpi == null || spi == null ? null : cpi * spi
    const compositeWork = remaining === 0 ? 0 : divide(remaining, factor)
    latest = {period: label, pv, ev, ac, sv: ev - pv, cv: ev - ac, cpi, spi, eac,
      atypical: finite(ac + remaining), composite: compositeWork == null ? null : finite(ac + compositeWork),
      etc: eac == null ? null : eac - ac, vac: eac == null ? null : bac - eac,
      tcpi: divide(remaining, bac - ac), tcpiEAC: eac == null ? null : divide(remaining, eac - ac)}
    return latest
  })
  if (!latest) throw new Error("Provide at least one actual reporting period")
  return {bac, rows, latest}
}
