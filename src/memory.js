// Page replacement algorithms. Each returns per-step frames for visualisation plus fault counts.

function run(refs, nFrames, chooseVictim, onHit = () => {}, onLoad = () => {}) {
  const frames = [];
  const steps = [];
  let faults = 0;
  refs.forEach((page, t) => {
    let hit = frames.includes(page), victim = null;
    if (hit) onHit(page, t, frames);
    else {
      faults++;
      if (frames.length < nFrames) frames.push(page);
      else {
        const i = chooseVictim(frames, t, refs);
        victim = frames[i];
        frames[i] = page;
      }
      onLoad(page, t, frames);
    }
    steps.push({ page, frames: frames.slice(), hit, victim });
  });
  return { faults, hits: refs.length - faults, hitRatio: refs.length ? (refs.length - faults) / refs.length : 0, steps };
}

export const PAGING = {
  fifo: {
    name: 'FIFO',
    run(refs, n) {
      const order = [];
      return run(refs, n, (frames) => frames.indexOf(order.shift()), () => {}, (p) => order.push(p));
    },
  },
  lru: {
    name: 'Least recently used',
    run(refs, n) {
      const last = new Map();
      return run(refs, n, (frames) => frames.reduce((bi, p, i) => (last.get(p) < last.get(frames[bi]) ? i : bi), 0),
        (p, t) => last.set(p, t), (p, t) => last.set(p, t));
    },
  },
  opt: {
    name: 'Optimal (Belady)',
    run(refs, n) {
      return run(refs, n, (frames, t, all) => {
        let best = 0, far = -1;
        frames.forEach((p, i) => {
          const next = all.indexOf(p, t + 1);
          const d = next === -1 ? Infinity : next;
          if (d > far) { far = d; best = i; }
        });
        return best;
      });
    },
  },
  clock: {
    name: 'Clock (second chance)',
    run(refs, n) {
      const ref = new Map();
      let hand = 0;
      return run(refs, n, (frames) => {
        for (;;) {
          const p = frames[hand];
          if (ref.get(p)) { ref.set(p, 0); hand = (hand + 1) % frames.length; }
          else { const v = hand; hand = (hand + 1) % frames.length; return v; }
        }
      }, (p) => ref.set(p, 1), (p) => ref.set(p, 1));
    },
  },
  lfu: {
    name: 'Least frequently used',
    run(refs, n) {
      const count = new Map(), loaded = new Map();
      return run(refs, n, (frames) => frames.reduce((bi, p, i) => {
        const a = count.get(p), b = count.get(frames[bi]);
        return a < b || (a === b && loaded.get(p) < loaded.get(frames[bi])) ? i : bi;
      }, 0), (p) => count.set(p, count.get(p) + 1), (p, t) => { count.set(p, 1); loaded.set(p, t); });
    },
  },
};

// Belady's anomaly: FIFO can fault MORE with more frames.
export function findBeladyAnomaly(refs, maxFrames = 7) {
  const faults = [];
  for (let n = 1; n <= maxFrames; n++) faults.push(PAGING.fifo.run(refs, n).faults);
  for (let n = 1; n < faults.length; n++) if (faults[n] > faults[n - 1]) return { frames: n + 1, faults, worse: faults[n], better: faults[n - 1] };
  return null;
}
