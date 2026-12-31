// All precedence constraints are expressed as lower bounds on start differences.
export function estimate(value) {
  const [o, m, p] = Array.isArray(value) ? value : [value, value, value]
  if ((Array.isArray(value) && value.length !== 3) ||
      ![o, m, p].every(Number.isFinite) || o < 0 || o > m || m > p)
    throw new Error("Expected a duration ≥ 0 or 0 ≤ O ≤ M ≤ P")
  const duration = o === p ? o : p > Number.MAX_VALUE / 6 ?
    m + ((p - m) - (m - o)) / 6 : (o + 4 * m + p) / 6
  if (!Number.isFinite(duration)) throw new Error("Duration overflow")
  return {duration, sigma: (p - o) / 6}
}

function prepare(tasks) {
  if (!Array.isArray(tasks) || !tasks.length) throw new Error("No activities")
  const byID = new Map()
  const rows = tasks.map(task => {
    if (typeof task.id !== "string" || !task.id) throw new Error("Missing activity ID")
    if (byID.has(task.id)) throw new Error("Duplicate activity " + task.id)
    const row = {...task, ...estimate(task.duration), incoming: [], outgoing: [], rank: 0}
    const cost = row.cost ?? 0
    if (!Number.isFinite(cost) || cost < 0 || (row.crash &&
        (!Number.isFinite(row.crash.duration) || row.crash.duration < 0 ||
         row.crash.duration > row.duration || !Number.isFinite(row.crash.cost) ||
         row.crash.cost < cost || (row.crash.duration === row.duration && row.crash.cost !== cost))))
      throw new Error("Invalid duration or cost bounds for " + task.id)
    row.cost = cost
    byID.set(row.id, row)
    return row
  })
  const links = []
  for (const row of rows) {
    for (const pred of row.predecessors ?? []) {
      const {id, type = "FS", lag = 0} = typeof pred === "string" ? {id: pred} : pred
      const prev = byID.get(id)
      if (!prev) throw new Error("Missing predecessor " + id + " for " + row.id)
      if (!["FS", "SS", "FF", "SF"].includes(type) || !Number.isFinite(lag))
        throw new Error("Invalid dependency on " + id)
      const weight = (type[0] === "F" ? prev.duration : 0) -
        (type[1] === "F" ? row.duration : 0) + lag
      const edge = {from: id, to: row.id, type, lag, weight}
      links.push(edge)
      row.incoming.push(edge)
      prev.outgoing.push(edge)
    }
    row.remaining = row.incoming.length
  }
  const order = rows.filter(r => !r.remaining)
  for (const prev of order) {
    for (const edge of prev.outgoing) {
      const row = byID.get(edge.to)
      row.rank = Math.max(row.rank, prev.rank + 1)
      if (--row.remaining === 0) order.push(row)
    }
  }
  if (order.length !== rows.length)
    throw new Error("Dependency cycle blocking " + rows.filter(r => r.remaining).map(r => r.id).join(", "))
  return {order, byID, links}
}

// A compact representation keeps even exponentially many tied paths lossless.
// Parallel tight links between the same activities represent one activity sequence.
export function* criticalPaths(graph) {
  const stack = graph.roots.slice().reverse().map(id => [id])
  while (stack.length) {
    const path = stack.pop()
    const next = graph.children[path[path.length - 1]]
    if (!next.length) yield path
    for (let j = next.length - 1; j >= 0; --j) stack.push(path.concat(next[j]))
  }
}

function criticalGraph(order, projectDuration, tolerance) {
  const children = Object.create(null)
  const roots = []
  const count = new Map()
  const risks = new Map()
  let selected = null
  let total = 0n
  for (let i = order.length - 1; i >= 0; --i) {
    const row = order[i]
    if (row.tf !== 0) continue
    const next = [...new Set(row.outgoing.filter(e => e.critical).map(e => e.to))]
    children[row.id] = next
    let paths = next.length ? 0n : 1n
    for (const id of next) paths += count.get(id)
    count.set(row.id, paths)

    // A path crosses the duration only if it enters and leaves at different
    // events. F → S contributes -duration, which still adds its variance.
    // Keep both states since even parallel tight links may use different events.
    const states = {}
    for (const entry of ["S", "F"]) {
      let best = null
      for (const edge of row.outgoing) {
        if (!edge.critical) continue
        const tail = risks.get(edge.to)[edge.type[1]]
        const sigma = entry === edge.type[0] ? tail.sigma : Math.hypot(row.sigma, tail.sigma)
        if (!best || sigma > best.sigma) best = {id: row.id, sigma, tail}
      }
      if (projectDuration - row.ef <= tolerance) {
        const sigma = entry === "S" ? row.sigma : 0
        if (!best || sigma > best.sigma) best = {id: row.id, sigma, tail: null}
      }
      states[entry] = best
    }
    risks.set(row.id, states)
    if (!row.incoming.some(e => e.critical)) {
      roots.push(row.id)
      total += paths
    }
    if (row.es <= tolerance && (!selected || states.S.sigma >= selected.sigma)) selected = states.S
  }
  const riskPath = []
  for (let state = selected; state; state = state.tail) riskPath.push(state.id)
  if (!Number.isFinite(selected.sigma)) throw new Error("PERT uncertainty overflow")
  return {roots: roots.reverse(), children, count: total.toString(), riskPath,
    sigma: selected.sigma}
}

export function schedule(tasks, pathLimit = 4096) {
  const {order, byID, links} = prepare(tasks)
  let projectDuration = 0
  for (const row of order) {
    row.es = 0
    for (const edge of row.incoming)
      row.es = Math.max(row.es, byID.get(edge.from).es + edge.weight)
    row.ef = row.es + row.duration
    projectDuration = Math.max(projectDuration, row.ef)
  }
  if (!Number.isFinite(projectDuration)) throw new Error("Project duration overflow")
  const tolerance = Number.EPSILON * 8 * order.length * projectDuration
  function slack(n) {
    if (n < -tolerance) throw new Error("Negative float beyond numerical tolerance")
    return n <= tolerance ? 0 : n
  }
  // Every finish feeds a common sink. A successor with an SS or SF link can
  // finish before its predecessor. Limiting only terminal rows would miss this.
  for (let i = order.length - 1; i >= 0; --i) {
    const row = order[i]
    row.tf = row.ff = slack(projectDuration - row.ef)
    for (const edge of row.outgoing) {
      const next = byID.get(edge.to)
      edge.slack = slack(next.es - (row.es + edge.weight))
      if (!Number.isFinite(edge.slack)) throw new Error("Dependency slack overflow")
      row.tf = Math.min(row.tf, edge.slack + next.tf)
      row.ff = Math.min(row.ff, edge.slack)
    }
    row.ls = row.es + row.tf
    row.lf = row.ef + row.tf
    for (const edge of row.outgoing)
      edge.critical = row.tf === 0 && byID.get(edge.to).tf === 0 && edge.slack === 0
    delete row.remaining
  }
  const graph = criticalGraph(order, projectDuration, tolerance)
  const paths = []
  if (pathLimit > 0) {
    for (const path of criticalPaths(graph)) {
      paths.push(path)
      if (paths.length >= pathLimit) break
    }
  }
  return {projectDuration, activities: order, links, graph, paths}
}
