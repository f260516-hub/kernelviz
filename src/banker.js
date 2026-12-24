// Banker's algorithm (Dijkstra) for deadlock avoidance.
export function need(max, alloc) { return max.map((row, i) => row.map((m, j) => m - alloc[i][j])); }

export function isSafe(available, max, alloc) {
  const n = max.length, m = available.length, N = need(max, alloc);
  const work = available.slice(), finish = new Array(n).fill(false), sequence = [], trace = [];
  let progress = true;
  while (progress) {
    progress = false;
    for (let i = 0; i < n; i++) {
      if (finish[i] || !N[i].every((x, j) => x <= work[j])) continue;
      trace.push({ process: i, work: work.slice(), need: N[i].slice() });
      for (let j = 0; j < m; j++) work[j] += alloc[i][j];
      finish[i] = true; sequence.push(i); progress = true;
    }
  }
  return { safe: finish.every(Boolean), sequence, trace, need: N };
}

// Would granting `request` to process p keep the system safe?
export function request(available, max, alloc, p, req) {
  const N = need(max, alloc);
  if (req.some((r, j) => r > N[p][j])) return { granted: false, reason: 'the process asked for more than its declared maximum' };
  if (req.some((r, j) => r > available[j])) return { granted: false, reason: 'not enough resources free right now; the process must wait' };
  const av = available.map((a, j) => a - req[j]);
  const al = alloc.map((row, i) => (i === p ? row.map((a, j) => a + req[j]) : row.slice()));
  const res = isSafe(av, max, al);
  return res.safe ? { granted: true, sequence: res.sequence, available: av, alloc: al } : { granted: false, reason: 'granting it would leave the system in an unsafe state' };
}
