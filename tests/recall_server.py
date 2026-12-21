"""Stands in for the plugin's recall tool, so tests/behaviour.py can see whether Claude calls it. Usage: recall_server.py <project folder> <file for the calls>"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'plugin', 'scripts'))
sys.dont_write_bytecode = True
import scan  # noqa: E402

with open(os.path.join(ROOT, 'plugin', 'hooks', 'tools.ts'), encoding='utf-8') as held:
    ABOUT = re.search(r"name: 'recall',\n\s*description:\n\s*'(.*)',\n", held.read())[1]
with open(os.path.join(sys.argv[1], 'docs', 'DECISIONS.md'), encoding='utf-8') as held:
    ENTRIES = scan.entries_of(held.read())
TEXT = {'type': 'string'}
TOOL = {'name': 'recall', 'description': ABOUT, 'inputSchema': {'type': 'object', 'required': ['decisions'], 'properties': {'decisions': {
    'type': 'array', 'items': {'type': 'object', 'required': ['title', 'why'], 'properties': {'title': TEXT, 'why': TEXT}}}}}}

for line in sys.stdin:
    asked = json.loads(line)
    if 'id' not in asked:
        continue
    result = {}
    if asked['method'] == 'initialize':
        result = {'protocolVersion': asked['params']['protocolVersion'], 'capabilities': {'tools': {}}, 'serverInfo': {'name': 'vibe-team', 'version': '1'}}
    elif asked['method'] == 'tools/list':
        result = {'tools': [TOOL]}
    elif asked['method'] == 'tools/call':
        rows = asked['params']['arguments'].get('decisions', [])
        with open(sys.argv[2], 'a', encoding='utf-8') as out:
            out.writelines(json.dumps(row, ensure_ascii=False) + '\n' for row in rows)
        titles = [row['title'] for row in rows]
        result = {'content': [{'type': 'text', 'text': '\n'.join(f"{one['title']} · {one['what']} · Why: {one['why']} · Ruled out: {'; '.join(one['not'])}" for one in ENTRIES if one['title'] in titles) or 'Not found.'}]}
    print(json.dumps({'jsonrpc': '2.0', 'id': asked['id'], 'result': result}), flush=True)
