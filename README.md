# Kernelviz

**An interactive operating systems lab** for the topics every OS course covers: CPU scheduling, page replacement, disk scheduling and deadlock avoidance. Edit the inputs and watch Gantt charts, frame tables and head-movement plots update instantly. Every algorithm is tested against the worked examples in Silberschatz, Galvin and Gagne's *Operating System Concepts*.

**Open it:** https://f260516-hub.github.io/kernelviz/

## What it simulates

**CPU scheduling** (tick-by-tick simulator with arrivals, preemption, idle time and optional context-switch cost)
- First come first served, shortest job first, shortest remaining time first
- Priority, non-preemptive and preemptive, with optional **aging** to prevent starvation
- Round robin with any quantum
- Multilevel feedback queue (quanta 2, 4, 8; demotion on full quantum; higher levels preempt lower)
- Gantt chart, per-process finish, turnaround, waiting and response times, CPU utilisation, throughput, context switches, and a comparison of every algorithm on your workload

**Page replacement:** FIFO, LRU, Optimal (Belady), Clock (second chance) and LFU, with a step-by-step frame table, hit/miss markers, fault comparison, and automatic detection of **Belady's anomaly**.

**Disk scheduling:** FCFS, SSTF, SCAN, C-SCAN, LOOK and C-LOOK, with a plot of the head's path and total movement.

**Banker's algorithm:** safety check with a safe sequence, and resource-request evaluation that explains why a request is refused (over the declared maximum, not enough free, or unsafe).

## Tests

`npm test` runs 13 tests. Most check exact textbook answers:

| Check | Expected |
|---|---|
| FCFS convoy example (24, 3, 3) | average wait 17 |
| SJF (6, 8, 7, 3) | average wait 7 |
| SRTF with arrivals | average wait 6.5 and the right preemption order |
| Round robin, quantum 4 | average wait 17/3 |
| Non-preemptive priority, five jobs | average wait 8.2 |
| FIFO / LRU / OPT on the 20-reference string, 3 frames | 15 / 12 / 9 faults |
| Belady's string 1 2 3 4 1 2 5 1 2 3 4 5 | 9 faults with 3 frames, 10 with 4 |
| Disk queue 98 183 37 122 14 124 65 67, head 53 | FCFS 640, SSTF 236, SCAN 236, C-SCAN 382, LOOK 299, C-LOOK 322 |
| Banker's example | safe sequence P1 P3 P4 P0 P2; the three textbook requests granted or refused correctly |

Plus property tests: aging helps a starving job, MLFQ lets a short job finish fast behind a long one, every job runs exactly its burst under every algorithm (with idle gaps), context-switch costs add up, and on 50 random reference strings nothing beats OPT and frames never overflow or duplicate.

## Run locally

```bash
python3 -m http.server 8000   # open http://localhost:8000
npm test
```

## Built with AI

This project was built openly with AI, by a first-year computer science student who wanted a better way to study operating systems.

- **Aoun** chose the project, set the goals (cover the whole OS syllabus, match the textbook exactly, make it interactive) and directs the work.
- **Claude** (Anthropic's AI assistant) wrote the simulators, the interface, the tests and this README.
- Tests run on every push with GitHub Actions.

## License

MIT
