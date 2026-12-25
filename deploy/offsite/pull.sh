#!/bin/bash
# 在另一台机器上取回封好的备份。这里没有解密钥匙,只存密文。留 14 天,再加 8 周的每周一份。
# 用法: pull.sh <目录> <ssh 目标>    目录里要有 ssh、known_hosts
set -euo pipefail; umask 077
D=$1; S=$D/store; mkdir -p "$S"; exec 9>"$D/.lock"; flock -n 9 || exit 0
N=$S/.new; trap 'rm -f "$N"' EXIT
ssh -T -i "$D/ssh" -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$D/known_hosts" -o ConnectTimeout=20 "$2" </dev/null | head -c 1073741824 > "$N"
[ "$(head -c 8 "$N")" = SAMESEA1 ] || { echo '取回来的不是封好的备份' >&2; exit 1; }
L=$(ls -1 "$S"/sea-*.sea 2>/dev/null | tail -n 1 || true); if [ -n "$L" ] && cmp -s "$N" "$L"; then echo '还是上次那份,海那边没有封新的' >&2; exit 1; fi
mv "$N" "$S/sea-$(date -u +%Y%m%dT%H%M%S).sea"
python3 -I - "$S" <<'P'
import sys,pathlib,datetime as d
s=pathlib.Path(sys.argv[1]);keep,D,W=set(),set(),set()
for f in sorted(s.glob('sea-*.sea'),reverse=True):
    t=d.datetime.strptime(f.name[4:19],'%Y%m%dT%H%M%S');a,b=t.date(),t.isocalendar()[:2]
    if a not in D and len(D)<14:D.add(a);keep.add(f)
    if b not in W and len(W)<8:W.add(b);keep.add(f)
for f in s.glob('sea-*.sea'):
    if f not in keep:f.unlink()
print('手上留着',len(keep),'份')
P
