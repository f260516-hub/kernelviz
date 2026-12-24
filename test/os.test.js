import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALGORITHMS } from '../src/sched.js';
import { PAGING, findBeladyAnomaly } from '../src/memory.js';
import { diskSchedule } from '../src/disk.js';
import { isSafe, request } from '../src/banker.js';

const P = (id, arrival, burst, priority = 0) => ({ id, arrival, burst, priority });
const near = (a, b) => Math.abs(a - b) < 1e-9;

// Expected values are the worked examples in Silberschatz, Galvin & Gagne, "Operating System Concepts".
test('FCFS: convoy effect example, average wait 17', () => {
  const r = ALGORITHMS.fcfs.run([P('P1', 0, 24), P('P2', 0, 3), P('P3', 0, 3)]);
  assert.equal(r.avgWaiting, 17);
  assert.deepEqual(r.timeline.map((s) => [s.id, s.start, s.end]), [['P1', 0, 24], ['P2', 24, 27], ['P3', 27, 30]]);
});

test('SJF: average wait 7', () => {
  assert.equal(ALGORITHMS.sjf.run([P('P1', 0, 6), P('P2', 0, 8), P('P3', 0, 7), P('P4', 0, 3)]).avgWaiting, 7);
});

test('SRTF (preemptive SJF): average wait 6.5', () => {
  const r = ALGORITHMS.srtf.run([P('P1', 0, 8), P('P2', 1, 4), P('P3', 2, 9), P('P4', 3, 5)]);
  assert.equal(r.avgWaiting, 6.5);
  assert.deepEqual(r.timeline.map((s) => s.id), ['P1', 'P2', 'P4', 'P1', 'P3']);
});

test('Round robin with quantum 4: average wait 17/3', () => {
  const r = ALGORITHMS.rr.run([P('P1', 0, 24), P('P2', 0, 3), P('P3', 0, 3)], { quantum: 4 });
  assert.ok(near(r.avgWaiting, 17 / 3));
  assert.deepEqual(r.timeline.slice(0, 4).map((s) => [s.id, s.start, s.end]), [['P1', 0, 4], ['P2', 4, 7], ['P3', 7, 10], ['P1', 10, 30]]);
});

test('Priority (non-preemptive): average wait 8.2', () => {
  const ps = [P('P1', 0, 10, 3), P('P2', 0, 1, 1), P('P3', 0, 2, 4), P('P4', 0, 1, 5), P('P5', 0, 5, 2)];
  assert.ok(near(ALGORITHMS.priority.run(ps).avgWaiting, 8.2));
});

test('aging stops a low-priority job from starving', () => {
  // A stream of high-priority jobs; without aging the low-priority job runs last.
  const ps = [P('low', 0, 3, 9), ...Array.from({ length: 10 }, (_, i) => P(`hi${i}`, i * 3, 3, 1))];
  const noAging = ALGORITHMS.ppriority.run(ps).perProcess.find((p) => p.id === 'low');
  const aging = ALGORITHMS.ppriority.run(ps, { aging: 2 }).perProcess.find((p) => p.id === 'low');
  assert.ok(aging.finish < noAging.finish, `${aging.finish} vs ${noAging.finish}`);
});

test('MLFQ demotes long jobs and lets short jobs finish quickly', () => {
  const r = ALGORITHMS.mlfq.run([P('long', 0, 30), P('short', 5, 2)]);
  const short = r.perProcess.find((p) => p.id === 'short');
  assert.ok(short.turnaround <= 4, `short turnaround ${short.turnaround}`);
  assert.equal(r.makespan, 32);
});

test('every algorithm runs every job to completion, handles idle gaps and counts context switches', () => {
  const ps = [P('A', 0, 3, 2), P('B', 10, 2, 1), P('C', 11, 4, 3)];
  for (const [k, a] of Object.entries(ALGORITHMS)) {
    const r = a.run(ps, { quantum: 2 });
    for (const p of ps) assert.equal(r.timeline.filter((s) => s.id === p.id).reduce((t, s) => t + s.end - s.start, 0), p.burst, k);
    assert.ok(r.timeline.some((s) => s.id === 'idle'), `${k} idle`);
    assert.ok(r.utilization < 1);
  }
  const withCost = ALGORITHMS.rr.run([P('A', 0, 4), P('B', 0, 4)], { quantum: 2, switchCost: 1 });
  assert.equal(withCost.makespan, 11); // 8 units of work + 3 switches
  assert.equal(withCost.contextSwitches, 3);
});

const REFS = [7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1];

test('page replacement fault counts match the textbook (3 frames)', () => {
  assert.equal(PAGING.fifo.run(REFS, 3).faults, 15);
  assert.equal(PAGING.lru.run(REFS, 3).faults, 12);
  assert.equal(PAGING.opt.run(REFS, 3).faults, 9);
});

test('OPT is never beaten, and every algorithm stays within the frame limit', () => {
  let s = 3; const r = () => { s = (s * 16807) % 2147483647; return s; };
  for (let trial = 0; trial < 50; trial++) {
    const refs = Array.from({ length: 60 }, () => r() % 9);
    const n = 2 + (trial % 4);
    const opt = PAGING.opt.run(refs, n).faults;
    for (const [k, a] of Object.entries(PAGING)) {
      const res = a.run(refs, n);
      assert.ok(res.faults >= opt, `${k} beat OPT`);
      assert.ok(res.steps.every((st) => st.frames.length <= n && new Set(st.frames).size === st.frames.length), k);
    }
  }
});

test("Belady's anomaly appears for FIFO on the classic string", () => {
  const a = findBeladyAnomaly([1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5]);
  assert.deepEqual([a.frames, a.better, a.worse], [4, 9, 10]);
  assert.equal(findBeladyAnomaly(REFS.slice(0, 5)), null);
});

const QUEUE = [98, 183, 37, 122, 14, 124, 65, 67];

test('disk scheduling head movement matches the textbook', () => {
  assert.equal(diskSchedule('fcfs', QUEUE, 53).movement, 640);
  assert.equal(diskSchedule('sstf', QUEUE, 53).movement, 236);
  assert.equal(diskSchedule('scan', QUEUE, 53, { direction: 'down' }).movement, 236);
  assert.equal(diskSchedule('cscan', QUEUE, 53).movement, 382);
  assert.equal(diskSchedule('look', QUEUE, 53).movement, 299);
  assert.equal(diskSchedule('clook', QUEUE, 53).movement, 322);
});

const AVAIL = [3, 3, 2];
const MAX = [[7, 5, 3], [3, 2, 2], [9, 0, 2], [2, 2, 2], [4, 3, 3]];
const ALLOC = [[0, 1, 0], [2, 0, 0], [3, 0, 2], [2, 1, 1], [0, 0, 2]];

test("Banker's algorithm finds a safe sequence and judges requests", () => {
  const s = isSafe(AVAIL, MAX, ALLOC);
  assert.ok(s.safe);
  assert.deepEqual(s.sequence, [1, 3, 4, 0, 2]);
  const r1 = request(AVAIL, MAX, ALLOC, 1, [1, 0, 2]);
  assert.ok(r1.granted);
  assert.equal(request(r1.available, MAX, r1.alloc, 4, [3, 3, 0]).granted, false);
  const r3 = request(r1.available, MAX, r1.alloc, 0, [0, 2, 0]);
  assert.equal(r3.granted, false); assert.match(r3.reason, /unsafe/);
  assert.match(request(AVAIL, MAX, ALLOC, 1, [2, 0, 0]).reason, /maximum/);
});
