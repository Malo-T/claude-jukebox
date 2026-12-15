#!/usr/bin/env python3
"""Sums the shim logs of run.sh: calls and CPU of node zik and busctl, per scenario and version."""
import json, pathlib, sys
logs = pathlib.Path(__file__).parent / 'logs'
SECS = 60
rows = []
for scenario in ['idle', 'tracks', 'ticks']:
    for version in ['before', 'after']:
        f = logs / f'{version}-{scenario}.log'
        if not f.exists():
            continue
        r = dict(scenario=scenario, version=version, zik=0, zik_cpu=0.0, busctl=0, busctl_cpu=0.0, monitor_cpu=0.0, zik_wall=[], busctl_wall=[])
        for line in f.read_text().splitlines():
            parts = line.split(' ', 4)
            if len(parts) < 5 or parts[0] not in ('node', 'busctl'):
                continue
            wall, cpu, args = float(parts[1]), float(parts[2]) + float(parts[3]), parts[4]
            if parts[0] == 'node':
                r['zik'] += 1; r['zik_cpu'] += cpu; r['zik_wall'].append(wall)
            elif ' monitor ' in args:
                r['monitor_cpu'] += cpu
            else:
                r['busctl'] += 1; r['busctl_cpu'] += cpu; r['busctl_wall'].append(wall)
        t = (logs / f'{version}-{scenario}.time').read_text().split()
        r['secs'] = round(float(t[1]) - float(t[0]), 1)
        per_min = 60 / r['secs']
        for k in ('zik', 'busctl'):
            r[k + '_per_min'] = round(r[k] * per_min, 1)
        r['cpu'] = (r['zik_cpu'] + r['busctl_cpu'] + r['monitor_cpu']) * per_min
        r['core_pct_1'] = 100 * r['cpu'] / 60
        r['core_pct_5'] = 5 * r['core_pct_1']
        r['zik_wall_ms'] = round(1000 * sum(r['zik_wall']) / len(r['zik_wall'])) if r['zik_wall'] else 0
        r['busctl_wall_ms'] = round(1000 * sum(r['busctl_wall']) / len(r['busctl_wall']), 1) if r['busctl_wall'] else 0
        del r['zik_wall'], r['busctl_wall']
        rows.append(r)
if '--json' in sys.argv:
    print(json.dumps(rows, indent=1)); sys.exit()
print(f"{'scenario':8} {'version':7} {'secs':>7} {'zik/min':>8} {'busctl/min':>10} {'CPU s/min':>9} {'% core x1':>9} {'% core x5':>9} {'zik ms':>6} {'busctl ms':>9}")
for r in rows:
    print(f"{r['scenario']:8} {r['version']:7} {r['secs']:>7} {r['zik_per_min']:>8} {r['busctl_per_min']:>10} {r['cpu']:>9.3f} {r['core_pct_1']:>9.2f} {r['core_pct_5']:>9.2f} {r['zik_wall_ms']:>6} {r['busctl_wall_ms']:>9}")
