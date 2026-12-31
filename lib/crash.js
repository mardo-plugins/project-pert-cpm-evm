import {schedule} from "./schedule.js"

// Primal-dual time/cost tradeoff. Event times are feasible potentials.
// An activity's normal duration has capacity equal to its marginal cost.
// Its minimum duration, all precedence links and bounds have infinite capacity.
// Reverse residual arcs allow previous reductions to be undone when paths tie.
export function crashSchedule(tasks, target, checkBudget = () => {}) {
  if (!Number.isFinite(target) || target < 0) throw new Error("Target must be nonnegative")
  const base = schedule(tasks, 0)
  const rows = base.activities
  const source = rows.length * 2, sink = source + 1
  const time = Array(sink + 1).fill(0)
  time[sink] = base.projectDuration
  const tolerance = 16 * Number.EPSILON * rows.length * base.projectDuration
  const adj = time.map(() => [])
  const ids = new Map()
  let normalCost = 0
  function arc(u, v, length, capacity = Infinity) {
    const forward = {to: v, length, capacity, reverse: adj[v].length}
    const backward = {to: u, length: -length, capacity: 0, reverse: adj[u].length}
    adj[u].push(forward)
    adj[v].push(backward)
  }
  const activities = rows.map((row, i) => {
    const s = 2 * i, f = s + 1
    ids.set(row.id, s)
    time[s] = row.es
    time[f] = row.ef
    normalCost += row.cost
    const minimum = row.crash?.duration ?? row.duration
    const slope = minimum === row.duration ? 0 :
      (row.crash.cost - row.cost) / (row.duration - minimum)
    if (!Number.isFinite(slope)) throw new Error("Cost slope overflow for " + row.id)
    arc(source, s, 0)
    arc(f, sink, 0)
    arc(s, f, minimum)
    arc(f, s, -row.duration)
    if (minimum < row.duration && slope > 0) arc(s, f, row.duration, slope)
    return {id: row.id, normal: row.duration, minimum, slope, duration: row.duration, cost: row.cost}
  })
  if (!Number.isFinite(normalCost)) throw new Error("Total cost overflow")
  for (const edge of base.links) {
    const u = ids.get(edge.from) + Number(edge.type[0] === "F")
    const v = ids.get(edge.to) + Number(edge.type[1] === "F")
    arc(u, v, edge.lag)
  }

  // Augment only along tight residual arcs. When no augmenting path
  // remains, the vertices reachable from the origin define a cheapest cut.
  function minimumCut() {
    for (;;) {
      checkBudget()
      const seen = new Set([source])
      const previous = []
      for (const u of seen) {
        for (const edge of adj[u]) {
          if (edge.capacity <= 0 || seen.has(edge.to) ||
              time[edge.to] - time[u] - edge.length > tolerance) continue
          previous[edge.to] = {u, edge}
          seen.add(edge.to)
        }
        if (seen.has(sink)) break
      }
      if (!seen.has(sink)) return seen
      let amount = Infinity
      for (let v = sink; v !== source; v = previous[v].u)
        amount = Math.min(amount, previous[v].edge.capacity)
      if (amount === Infinity) return null
      for (let v = sink; v !== source; v = previous[v].u) {
        const {edge} = previous[v]
        edge.capacity -= amount
        adj[v][edge.reverse].capacity += amount
      }
    }
  }

  const steps = []
  let totalCost = normalCost
  while (time[sink] - target > tolerance) {
    const seen = minimumCut()
    if (!seen) break
    let delta = time[sink] - target
    for (const u of seen) {
      for (const edge of adj[u]) {
        if (edge.capacity > 0 && !seen.has(edge.to))
          delta = Math.min(delta, time[edge.to] - time[u] - edge.length)
      }
    }
    if (delta <= tolerance) throw new Error("Cannot resolve cut at this numerical precision")
    for (let i = 0; i <= sink; ++i) if (!seen.has(i)) time[i] -= delta
    const cut = [], restored = []
    let cost = 0, slope = 0
    activities.forEach((a, i) => {
      const direction = Number(seen.has(2 * i)) - Number(seen.has(2 * i + 1))
      if (direction) {
        const changed = direction > 0 ? cut : restored
        changed.push(a.id)
        slope += a.slope * direction
        a.duration = Math.max(a.minimum, Math.min(a.normal, a.duration - direction * delta))
        a.cost = rows[i].cost + a.slope * (a.normal - a.duration)
      }
      cost += a.cost
    })
    if (!Number.isFinite(cost) || cost < totalCost - 1e-11 * Math.max(1, totalCost))
      throw new Error("Invalid time-cost transition")
    totalCost = Math.max(cost, totalCost)
    steps.push({duration: time[sink], delta, cut, restored, slope, totalCost})
  }
  const plan = schedule(activities.map((a, i) => ({id: a.id, name: rows[i].name,
    predecessors: rows[i].predecessors, duration: a.duration, cost: a.cost})), 128)
  return {target, reached: plan.projectDuration <= target + tolerance, normalCost,
    totalCost, extraCost: totalCost - normalCost, steps, activities, plan}
}
