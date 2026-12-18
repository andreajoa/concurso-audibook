import json, sys
from collections import deque
pages = json.load(open(sys.argv[1]))["res"]
links = {p["url"]: set(p.get("links", [])) for p in pages}
root = "https://www.concursotrilhaaprova.online/"
depth = {root: 0}; q = deque([root])
while q:
    s = q.popleft()
    for d in links.get(s, ()):
        if d in links and d not in depth: depth[d] = depth[s] + 1; q.append(d)
miss = sorted(set(links) - set(depth))
from collections import Counter
print(f"BFS alcancaveis={len(depth)}/{len(links)} por_profundidade={dict(sorted(Counter(depth.values()).items()))} faltando={miss[:10]}")
bad = [p["url"] for p in pages if p.get("status") != 200]
print("BFS status_nao_200:", bad[:10])
sys.exit(1 if miss or bad else 0)
