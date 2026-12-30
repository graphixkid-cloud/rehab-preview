"""Write server/src/library.json: the exercise list the sheet reader matches against.

Reads clips/manifest.json and, when present, tools/aliases.json (clinic names, pending PT review).
Run after tools/build_clips.py. Usage: python3 tools/build_server_library.py [aliases.json]
"""
import json, sys, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
manifest = json.loads((root / "clips/manifest.json").read_text())
alias_path = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else root / "tools/aliases.json"
aliases = json.loads(alias_path.read_text()) if alias_path.exists() else {}
out = []
for ex in manifest["exercises"]:
    names = list(dict.fromkeys((ex.get("aliases") or []) + aliases.get(ex["id"], [])))
    out.append({"id": ex["id"], "name": ex["name"], "area": ex["area"], "position": ex["position"], "aliases": names})
(root / "server/src/library.json").write_text(json.dumps(out, indent=1) + "\n")
print(f"{len(out)} exercises, {sum(len(e['aliases']) for e in out)} other names")
