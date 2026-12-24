// CPU scheduling simulator. Every algorithm advances a discrete clock one time unit at a time,
// so preemption, arrivals and context switches interleave exactly.
// A process: { id, arrival, burst, priority (lower number = higher priority) }.

function metrics(procs, timeline, contextSwitches) {
  const per = procs.map((p) => {
    const slices = timeline.filter((s) => s.id === p.id);
    const finish = Math.max(...slices.map((s) => s.end));
    const first = Math.min(...slices.map((s) => s.start));
    return { id: p.id, arrival: p.arrival, burst: p.burst, finish, turnaround: finish - p.arrival, waiting: finish - p.arrival - p.burst, response: first - p.arrival };
  });
  const n = per.length || 1;
  const end = Math.max(0, ...timeline.map((s) => s.end));
  const start = Math.min(...procs.map((p) => p.arrival));
  const busy = timeline.filter((s) => s.id !== 'idle' && s.id !== 'cs').reduce((a, s) => a + s.end - s.start, 0);
  return {
    timeline, perProcess: per, contextSwitches,
    avgWaiting: per.reduce((a, p) => a + p.waiting, 0) / n,
    avgTurnaround: per.reduce((a, p) => a + p.turnaround, 0) / n,
    avgResponse: per.reduce((a, p) => a + p.response, 0) / n,
    utilization: end > start ? busy / (end - start) : 1,
    throughput: per.length / Math.max(1, end - start),
    makespan: end,
  };
}

/**
 * Generic tick-based scheduler.
 * pick(ready, running, t, state) returns the process to run this tick.
 * opts.quantum enables time slicing; opts.switchCost adds context-switch time between different processes.
 */
function simulate(procsIn, pick, { switchCost = 0, quantum = Infinity, onQuantumExpire } = {}) {
  const procs = procsIn.map((p) => ({ ...p, remaining: p.burst, queue: 0, waitedSince: p.arrival }));
  const timeline = [];
  const add = (id, start, end) => {
    const last = timeline[timeline.length - 1];
    if (last && last.id === id && last.end === start) last.end = end;
    else timeline.push({ id, start, end });
  };
  let t = Math.min(...procs.map((p) => p.arrival));
  let running = null, sliceUsed = 0, switches = 0, lastRun = null;
  const state = { ready: [] };
  let guard = 0;
  while (procs.some((p) => p.remaining > 0)) {
    if (++guard > 1e6) throw new Error('simulation did not finish');
    for (const p of procs) if (p.arrival === t) state.ready.push(p);
    if (running && sliceUsed >= quantum && running.remaining > 0) {
      if (onQuantumExpire) onQuantumExpire(running, state);
      state.ready.push(running);
      running = null;
    }
    const ready = state.ready.filter((p) => p.remaining > 0);
    if (!ready.length && !running) { add('idle', t, t + 1); t++; continue; }
    const candidates = running ? [running, ...ready.filter((p) => p !== running)] : ready;
    const next = pick(candidates, running, t, state);
    if (next !== running) {
      if (running && running.remaining > 0 && !state.ready.includes(running)) state.ready.push(running);
      state.ready = state.ready.filter((p) => p !== next);
      if (lastRun && lastRun !== next && switchCost > 0) {
        add('cs', t, t + switchCost);
        for (let k = 0; k < switchCost; k++) { t++; for (const p of procs) if (p.arrival === t) state.ready.push(p); }
        switches++;
      } else if (lastRun && lastRun !== next) switches++;
      running = next; sliceUsed = 0;
    }
    add(running.id, t, t + 1);
    running.remaining--; sliceUsed++; lastRun = running; t++;
    if (running.remaining === 0) { running.finishedAt = t; running = null; }
  }
  return metrics(procsIn, timeline, switches);
}

const byArrival = (a, b) => a.arrival - b.arrival || String(a.id).localeCompare(String(b.id));

export const ALGORITHMS = {
  fcfs: { name: 'First come, first served', run: (ps, o) => simulate(ps, (c, run) => run || c.slice().sort(byArrival)[0], o) },
  sjf: { name: 'Shortest job first', run: (ps, o) => simulate(ps, (c, run) => run || c.slice().sort((a, b) => a.burst - b.burst || byArrival(a, b))[0], o) },
  srtf: { name: 'Shortest remaining time first (preemptive)', run: (ps, o) => simulate(ps, (c, run) => c.slice().sort((a, b) => a.remaining - b.remaining || (a === run ? -1 : b === run ? 1 : byArrival(a, b)))[0], o) },
  priority: { name: 'Priority (non-preemptive)', run: (ps, o) => simulate(ps, (c, run) => run || c.slice().sort((a, b) => a.priority - b.priority || byArrival(a, b))[0], o) },
  ppriority: {
    name: 'Priority (preemptive, with aging)',
    // Aging: every `aging` ticks of waiting improves effective priority by 1, so low-priority jobs can't starve.
    run: (ps, o = {}) => simulate(ps, (c, run, t) => {
      // Effective priority improves with the total time a job has spent waiting in the ready queue.
      const waited = (p) => t - p.arrival - (p.burst - p.remaining);
      const eff = (p) => p.priority - (o.aging ? Math.floor(waited(p) / o.aging) : 0);
      return c.slice().sort((a, b) => eff(a) - eff(b) || (a === run ? -1 : b === run ? 1 : byArrival(a, b)))[0];
    }, o),
  },
  rr: {
    name: 'Round robin',
    run: (ps, o = {}) => simulate(ps, (c, run, t, state) => run || state.ready.find((p) => p.remaining > 0), { ...o, quantum: o.quantum || 2 }),
  },
  mlfq: {
    name: 'Multilevel feedback queue',
    // Three levels with quanta 2, 4 and 8 (last level effectively FCFS). New jobs start at the top;
    // using a whole quantum demotes a job; higher levels preempt lower ones.
    run: (ps, o = {}) => {
      const quanta = o.levels || [2, 4, 8];
      let used = 0, current = null;
      return simulate(ps, (c, run, t, state) => {
        if (run && run === current) {
          used++;
          const q = quanta[run.queue];
          const higher = c.some((p) => p !== run && p.queue < run.queue);
          if (used <= q && !higher) return run;
          if (used > q) { run.queue = Math.min(quanta.length - 1, run.queue + 1); }
        }
        const pool = state.ready.filter((p) => p.remaining > 0).concat(run && !state.ready.includes(run) ? [run] : []);
        const top = Math.min(...pool.map((p) => p.queue));
        const next = pool.find((p) => p.queue === top && p !== run) || pool.find((p) => p.queue === top);
        current = next; used = 1;
        return next;
      }, o);
    },
  },
};

export function runAll(procs, opts = {}) {
  const out = {};
  for (const [k, a] of Object.entries(ALGORITHMS)) out[k] = a.run(procs, opts);
  return out;
}
