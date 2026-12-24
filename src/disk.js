// Disk arm scheduling. Each returns the service order and total head movement in cylinders.

const total = (start, order) => order.reduce((acc, c, i) => acc + Math.abs(c - (i ? order[i - 1] : start)), 0);

export const DISK = {
  fcfs: { name: 'FCFS', run: (reqs, head) => reqs.slice() },
  sstf: {
    name: 'Shortest seek time first',
    run(reqs, head) {
      const left = reqs.slice(), order = [];
      let pos = head;
      while (left.length) {
        let bi = 0;
        left.forEach((c, i) => { if (Math.abs(c - pos) < Math.abs(left[bi] - pos)) bi = i; });
        pos = left.splice(bi, 1)[0]; order.push(pos);
      }
      return order;
    },
  },
  scan: {
    name: 'SCAN (elevator)',
    run(reqs, head, { max = 199, direction = 'up' } = {}) {
      const up = reqs.filter((c) => c >= head).sort((a, b) => a - b), down = reqs.filter((c) => c < head).sort((a, b) => b - a);
      if (direction === 'up') return down.length ? [...up, ...(up.at(-1) === max ? [] : [max]), ...down] : up;
      return up.length ? [...down, ...(down.at(-1) === 0 ? [] : [0]), ...up] : down;
    },
  },
  cscan: {
    name: 'C-SCAN',
    run(reqs, head, { max = 199 } = {}) {
      const up = reqs.filter((c) => c >= head).sort((a, b) => a - b), low = reqs.filter((c) => c < head).sort((a, b) => a - b);
      return low.length ? [...up, max, 0, ...low] : up;
    },
  },
  look: {
    name: 'LOOK',
    run(reqs, head) {
      const up = reqs.filter((c) => c >= head).sort((a, b) => a - b), down = reqs.filter((c) => c < head).sort((a, b) => b - a);
      return [...up, ...down];
    },
  },
  clook: {
    name: 'C-LOOK',
    run(reqs, head) {
      const up = reqs.filter((c) => c >= head).sort((a, b) => a - b), low = reqs.filter((c) => c < head).sort((a, b) => a - b);
      return [...up, ...low];
    },
  },
};

export function diskSchedule(alg, reqs, head, opts) {
  const order = DISK[alg].run(reqs, head, opts);
  return { order, movement: total(head, order) };
}
