import re,sys,glob
# caps from intended at 1e-4 (design table) per unknown /0.7
import os
F=float(os.environ.get('CAPF','1'))
cap={'four':279/0.7,'truss 1':2186/0.7,'truss 2':1769/0.7,'truss 3':1989/0.7,'truss 4':1308/0.7,'truss 5':3224/0.7,'wide':3628/0.7}
cap={k:v*F for k,v in cap.items()}
def key(name):
    for k in cap:
        if k in name: return k
res={}
for f in sorted(glob.glob('out_breakdown_*.txt')):
    tol=f[len('out_breakdown_'):-4]; prog=None
    for line in open(f):
        m=re.match(r'^(\S.*?): passed',line)
        if m: prog=m.group(1); continue
        m=re.match(r'^\s+(.*?)\s+ok\s+(\S+)\s+cycles\s+(\d+).*per unknown\s+(\d+).*balance\s+(\S+)\s+unit\s+(\S+)\s*(.*)$',line)
        if m and prog:
            k=key(m.group(1)); pu=int(m.group(4)); bal=float(m.group(5)); fault=m.group(7).strip()
            ok = (not fault) and bal<=1e-4 and pu<=cap[k]
            res.setdefault(prog,{}).setdefault(tol,[]).append((k,pu,bal,fault,ok))
for prog,d in res.items():
    print('\n'+prog)
    for tol in ['1e-2','3e-3','1e-3','1e-4','1e-5','1e-6','1e-8']:
        if tol not in d: continue
        rows=d[tol]; npass=sum(r[4] for r in rows)
        print(f'  stop {tol:5} pass {npass}/{len(rows)} ', ' '.join(f"{r[0][:7]}:{r[1]}{'' if r[4] else '*'}({r[2]:.0e}{' F' if r[3] else ''})" for r in rows))
