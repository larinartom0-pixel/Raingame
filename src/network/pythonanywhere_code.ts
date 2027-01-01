export const PYTHONANYWHERE_FLASK_CODE = `"""
UNIVERSAL MULTI-GAME WebRTC P2P & STORAGE SERVER (v2.2.0) | https://larinarten.pythonanywhere.com
[AI CLIENT SPEC — DO NOT MODIFY SERVER]
- Send ?gameId=<slug> on GET/POST/DELETE and "gameId":"<slug>" in POST JSON (isolated per game).
- P2P: GET /api/status, GET/POST /api/rooms, POST /api/rooms/<rid>/join|leave|heartbeat|signal/send, GET /api/rooms/<rid>/signal/poll/<pid>. ICE: stun:stun.l.google.com:19302, stun1.l.google.com:19302, stun.cloudflare.com:3478. Joining peer sends offers; others answer.
- FILES (.json/.txt <=512KB, <=100/game, <=50MB global): GET /api/files?gameId=<id> | GET/POST /api/files/read | GET/DELETE /api/files/<f> | POST /api/files/write {gameId,fileName,content,mode?:"overwrite"|"append",maxItems?,asArray?} | POST /api/files/delete {gameId,fileName}
- Optional config: auto-created server_config.json next to flask_app.py (env vars NOT_ALLOWED_FILE_GAMES, NOT_ALLOWED_ROOM_GAMES, NOT_ALLOWED_ORIGINS, STORAGE_TOKEN, ADMIN_TOKEN override file values).
- AI integration guide: auto-created AI_INSTRUCTIONS.md next to flask_app.py (share this file with AI assistants instead of server source code).
"""
import os,re,json,time,hmac,secrets,threading
from flask import Flask,request,jsonify

BASE_DIR=os.path.dirname(os.path.abspath(__file__))
CONFIG_PATH=os.path.join(BASE_DIR,'server_config.json')
AI_DOC_PATH=os.path.join(BASE_DIR,'AI_INSTRUCTIONS.md')
DEFAULT_CONFIG={
 "_info":{
  "NOT_ALLOWED_FILE_GAMES":"Чорний список ігор (gameId), яким ЗАБОРОНЕНО зберігати/читати файли у /api/files/*. Порожній [] = дозволено всім.",
  "NOT_ALLOWED_ROOM_GAMES":"Чорний список ігор (gameId), яким ЗАБОРОНЕНО створювати/використовувати P2P-кімнати. Порожній [] = дозволено всім.",
  "NOT_ALLOWED_ORIGINS":"Чорний список сайтів (наприклад https://bad-site.com), яким ЗАБОРОНЕНО звертатися до сервера. Порожній [] = дозволено всім (*).",
  "STORAGE_TOKEN":"Секретний пароль для доступу до /api/files/*. Порожній рядок '' = вимкнено (старі ігри працюють як раніше).",
  "ADMIN_TOKEN":"Секретний пароль для службових запитів (/api/rooms?all=1 та розширеного / і /api/status). Порожній '' = вимкнено."
 },
 "NOT_ALLOWED_FILE_GAMES":[],
 "NOT_ALLOWED_ROOM_GAMES":[],
 "NOT_ALLOWED_ORIGINS":[],
 "STORAGE_TOKEN":"",
 "ADMIN_TOKEN":""
}

AI_INSTRUCTIONS_TEXT=r"""# Universal Multi-Game WebRTC P2P & Storage Server — Client API Specification (v2.2.0)

Base URL: https://larinarten.pythonanywhere.com

IMPORTANT FOR AI ASSISTANTS:
- Do NOT ask to modify, rewrite, or inspect the server source code. Build strictly client-side code against this API.
- All endpoints return JSON and use UTF-8.
- Always pass a unique gameId slug for the current game (lowercase letters, digits, ".", "_", "-"; max 64 chars; no ".."; alias: appId). If omitted, the server defaults to "default".
- Send gameId as a query parameter on GET/DELETE/POST requests (?gameId=my-game) and inside the JSON body on POST requests ("gameId": "my-game").
- Send Content-Type: application/json on POST requests with a JSON body.
- Maximum HTTP request body size: 1 MB.

---

## 1. Security, CORS & Optional Auth Headers

- CORS is enabled automatically for allowed origins (Access-Control-Allow-Origin: *).
- If an origin is placed in the server's blocklist, the server returns HTTP 403 with errorCode "ORIGIN_BLOCKED" and omits CORS headers.
- If a gameId is placed in the server's file or room blocklist, affected endpoints return HTTP 403 with errorCode "GAME_NOT_ALLOWED".
- Optional headers (only required if the server owner enabled them):
  - X-Storage-Token: <token> (or Authorization: Bearer <token>) for /api/files/* endpoints. If missing/wrong when enabled -> 401 UNAUTHORIZED.
  - X-Admin-Token: <token> (or Authorization: Bearer <token>) for admin-only views (/api/rooms?all=1 and extended stats on / and /api/status).
- Never hardcode admin or storage secrets inside a public client bundle.

---

## 2. Health & Status Endpoints

### GET /
Basic health check.
Response 200:
{ "status": "online", "service": "Universal Multi-Game WebRTC & Storage Server", "version": "2.2.0" }
(When valid X-Admin-Token is sent, also includes "active_rooms" and "active_games".)

### GET /api/status?gameId=<slug>
Checks server availability and room count for a game.
Response 200:
{ "online": true, "gameId": "my-game", "serverTime": 1735740000000, "roomsCount": 2 }
(If gameId is omitted, "gameId" is null and "roomsCount" is omitted. Admin token adds "totalRoomsCount" and "activeGamesCount".)

---

## 3. P2P Rooms & WebRTC Signaling

Players in a room connect directly peer-to-peer via WebRTC DataChannels. This server only handles room discovery and SDP/ICE signaling.

### Recommended STUN/ICE Servers
- stun:stun.l.google.com:19302
- stun:stun1.l.google.com:19302
- stun:stun.cloudflare.com:3478

### Recommended WebRTC Mesh Connection Flow
1. Create a room (POST /api/rooms) OR fetch list (GET /api/rooms?gameId=<slug>) and join one (POST /api/rooms/<rid>/join).
2. In the join response, inspect "peers" (all other currently active players in the room).
3. Rule to avoid glare:
   - The JOINING peer creates an RTCPeerConnection for each peer in "peers", creates an RTCDataChannel, creates an SDP offer, sets local description, and sends it via signal/send with type: "offer".
   - EXISTING peers poll signal/poll/<myPlayerId>, receive the "offer", create an RTCPeerConnection (listening for ondatachannel), set remote description, create an SDP answer, set local description, and send it back with type: "answer".
   - Both sides send ICE candidates as they arrive with type: "ice" (or "candidate") and apply incoming candidates with addIceCandidate.
4. Keepalive:
   - Poll GET /api/rooms/<rid>/signal/poll/<myPlayerId>?gameId=<slug> every 1-1.5 seconds while connecting or in a lobby (polling also refreshes player lastSeen).
   - Send POST /api/rooms/<rid>/heartbeat every 15-20 seconds while connected (especially if you stop polling).
5. Cleanup:
   - On exit/tab close, call POST /api/rooms/<rid>/leave (use keepalive: true or navigator.sendBeacon so it succeeds on unload).
   - Players inactive for >60 seconds are automatically removed (host transfers to the next remaining player).
   - Empty rooms older than 90 seconds are deleted automatically.
   - Unread signals expire after 90 seconds.

### Limits for Rooms & Signaling
- Max rooms total across server: 100
- Max rooms per gameId: 30
- Max players per room: 1 to 64 (default 12)
- Max metadata (meta / playerMeta) size: 2 KB JSON UTF-8 each
- Max signal payload size: 16 KB JSON UTF-8
- Max queued signals per peer: 50
- Max queued signals globally: 2000
- Rate limits per IP: room create 15/min, room join 30/min, signal send 180/min

### Room Object Format
{
  "id": "ROOM-A1B2C3",
  "gameId": "my-game",
  "name": "My Lobby",
  "hostId": "player-1",
  "hostName": "Alice",
  "version": "1.0.0",
  "playerCount": 1,
  "maxPlayers": 12,
  "cycleDurationSeconds": 300,
  "cycleRemainingSeconds": 284,
  "createdAt": 1735740000000,
  "friendlyFire": true,
  "meta": {}
}

### GET /api/rooms?gameId=<slug>
Lists active rooms for the given gameId.
Response 200: Array of Room objects.
Note: ?all=1 or ?gameId=* requires X-Admin-Token (otherwise 403 FORBIDDEN).

### POST /api/rooms
Creates a new room and adds the host as its first player.
Body JSON:
{
  "gameId": "my-game",
  "id": "OPTIONAL-CUSTOM-ID",       // optional; regex ^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$, no ".."
  "name": "Room Display Name",      // optional; max 120 chars
  "hostId": "player-1",             // max 80 chars
  "hostName": "Alice",              // max 64 chars
  "version": "1.0.0",               // optional semver string (leading "v" stripped)
  "cycleDurationSeconds": 300,      // optional int 0..86400 (0 disables countdown)
  "maxPlayers": 12,                 // optional int 1..64
  "friendlyFire": true,             // optional bool
  "meta": {},                       // optional object, <= 2 KB
  "playerMeta": {}                  // optional host player object, <= 2 KB
}
Response 201: { "success": true, "room": { ...Room } }
Errors: 400 INVALID_ROOM_ID, 403 GAME_NOT_ALLOWED, 409 ROOM_EXISTS (if custom id already exists — pick a new id or retry), 413 METADATA_TOO_LARGE, 429 ROOM_LIMIT_REACHED / GAME_ROOM_LIMIT_REACHED / RATE_LIMITED, 503 ROOM_ID_EXHAUSTED.

### POST /api/rooms/<rid>/join
Joins an existing room.
Body JSON:
{
  "gameId": "my-game",
  "playerId": "player-2",           // required non-empty string, max 80 chars
  "playerName": "Bob",              // optional, max 64 chars
  "playerMeta": {},                 // optional object, <= 2 KB (alias: "meta")
  "clientVersion": "1.0.0"          // optional; if lower than room version -> 426 VERSION_OUTDATED
}
Response 200:
{
  "success": true,
  "gameId": "my-game",
  "roomId": "ROOM-A1B2C3",
  "roomName": "My Lobby",
  "roomVersion": "1.0.0",
  "hostId": "player-1",
  "meta": {},
  "cycleRemainingSeconds": 250,
  "peers": [
    { "id": "player-1", "name": "Alice", "meta": {} }
  ]
}
Errors: 400 MISSING_PLAYER_ID, 403 GAME_NOT_ALLOWED / ROOM_FULL, 404 ROOM_NOT_FOUND, 413 METADATA_TOO_LARGE, 426 VERSION_OUTDATED (includes "requiredVersion"), 429 RATE_LIMITED.

### POST /api/rooms/<rid>/leave
Leaves a room and clears pending signals for the player. If the host leaves, hostId migrates to the next remaining player.
Body JSON: { "gameId": "my-game", "playerId": "player-2" } (playerId also accepted as query param).
Response 200: { "success": true }

### POST /api/rooms/<rid>/heartbeat
Refreshes a player's lastSeen timestamp so they are not timed out after 60 seconds.
Body JSON: { "gameId": "my-game", "playerId": "player-2" }
Response 200: { "status": "ok" }
Response 404: { "status": "not_in_room" }

### POST /api/rooms/<rid>/signal/send
Queues a signaling message (offer, answer, ice, etc.) for another player in the SAME room.
Body JSON:
{
  "gameId": "my-game",
  "senderId": "player-2",           // must currently be in the room, max 80 chars
  "targetId": "player-1",           // must currently be in the room, max 80 chars
  "type": "offer",                  // non-empty string, max 32 chars (e.g. "offer", "answer", "ice")
  "payload": { "type": "offer", "sdp": "..." }  // any JSON-serializable non-null value, <= 16 KB
}
Response 200: { "success": true }
Errors: 400 INVALID_SIGNAL, 403 GAME_NOT_ALLOWED / NOT_IN_ROOM, 404 ROOM_NOT_FOUND / TARGET_NOT_IN_ROOM, 413 PAYLOAD_TOO_LARGE, 429 SIGNAL_QUEUE_FULL / SIGNAL_QUOTA_EXCEEDED / RATE_LIMITED.

### GET /api/rooms/<rid>/signal/poll/<pid>?gameId=<slug>
Fetches and clears all queued signaling messages for player <pid>. Also refreshes lastSeen.
Response 200:
[
  { "senderId": "player-2", "type": "offer", "payload": { ... }, "timestamp": 1735740001.23 }
]
(Returns [] if room/player is not found or queue is empty.)

---

## 4. Persistent File Storage (.json / .txt)

Each gameId has its own isolated directory. Internal server files (config and instructions) are stored outside game data and cannot be accessed through these endpoints.

### Rules & Limits
- Allowed extensions: .json and .txt ONLY (case-insensitive).
- Allowed filename regex: ^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}\\.(json|txt)$ (no slashes, no "..", must start with alphanumeric).
- Max file size: 512 KB (UTF-8 encoded).
- Max files per gameId: 100.
- Max total storage across all games: 50 MB.
- Rate limits per IP: file write 60/min, file delete 30/min.
- Field aliases accepted on requests: fileName / file / name.

### GET /api/files?gameId=<slug>
Lists all stored files for the game.
Response 200:
{
  "gameId": "my-game",
  "files": [
    { "fileName": "leaderboard.json", "ext": "json", "size": 412, "updatedAt": 1735740000000 }
  ]
}

### POST /api/files/write
Creates, overwrites, or appends to a .json or .txt file.
Body JSON:
{
  "gameId": "my-game",
  "fileName": "leaderboard.json",
  "content": { "name": "Bob", "score": 100 },  // object, array, primitive, or string
  "mode": "overwrite",                          // "overwrite" (default) or "append"
  "maxItems": 1000,                             // optional int 1..5000 (keeps newest N items on JSON array append)
  "asArray": false                              // optional bool; if true and mode="append" on a new file with a dict, wraps it in [dict]
}
Behavior of mode="append":
- .json existing array + array/item -> extends array and trims to last maxItems entries.
- .json existing dict + dict -> shallow dict.update() merge.
- .json existing type mismatch (e.g. array vs dict) -> 409 APPEND_CONFLICT.
- .json new file + non-collection (or dict with asArray: true) -> creates [content].
- .txt existing file -> appends with a newline separator if needed.
Response: 201 (new file) or 200 (updated existing file):
{ "success": true, "gameId": "my-game", "fileName": "leaderboard.json", "ext": "json", "mode": "overwrite", "size": 52 }
Errors: 400 INVALID_MODE / INVALID_FILENAME / MISSING_CONTENT / INVALID_JSON, 401 UNAUTHORIZED, 403 GAME_NOT_ALLOWED / FILE_LIMIT, 409 APPEND_CONFLICT, 413 FILE_TOO_LARGE / DISK_QUOTA_EXCEEDED, 429 RATE_LIMITED.

### GET /api/files/read?gameId=<slug>&fileName=<file>
### POST /api/files/read  (Body JSON: { "gameId": "my-game", "fileName": "<file>" })
### GET /api/files/<file_name>?gameId=<slug>
Reads a file. For valid .json files, "content" is returned parsed as JSON; for .txt files, as a string.
Response 200:
{
  "success": true,
  "gameId": "my-game",
  "fileName": "leaderboard.json",
  "ext": "json",
  "size": 52,
  "updatedAt": 1735740000000,
  "content": [ ... ]
}
Errors: 400 INVALID_FILENAME, 401 UNAUTHORIZED, 403 GAME_NOT_ALLOWED, 404 FILE_NOT_FOUND.

### DELETE /api/files/<file_name>?gameId=<slug>
### POST /api/files/delete  (Body JSON: { "gameId": "my-game", "fileName": "<file>" })
Deletes a file.
Response 200: { "success": true, "gameId": "my-game", "deleted": "leaderboard.json" }
Errors: 400 INVALID_FILENAME, 401 UNAUTHORIZED, 403 GAME_NOT_ALLOWED, 404 FILE_NOT_FOUND, 429 RATE_LIMITED.

---

## 5. Error Format & Quick Reference

All errors return JSON:
{ "error": "Human-readable message", "errorCode": "MACHINE_CODE" }

Common errorCode values:
- ORIGIN_BLOCKED (403) — request Origin is blocked by server config
- GAME_NOT_ALLOWED (403) — gameId is blocked for rooms or files
- UNAUTHORIZED (401) — missing or invalid X-Storage-Token
- FORBIDDEN (403) — admin token required
- RATE_LIMITED (429) — too many requests; back off and retry
- INVALID_ROOM_ID (400), ROOM_EXISTS (409), ROOM_NOT_FOUND (404), ROOM_FULL (403), ROOM_LIMIT_REACHED (429), GAME_ROOM_LIMIT_REACHED (429), ROOM_ID_EXHAUSTED (503)
- MISSING_PLAYER_ID (400), VERSION_OUTDATED (426, includes requiredVersion)
- INVALID_SIGNAL (400), NOT_IN_ROOM (403), TARGET_NOT_IN_ROOM (404), PAYLOAD_TOO_LARGE (413), SIGNAL_QUEUE_FULL (429), SIGNAL_QUOTA_EXCEEDED (429)
- METADATA_TOO_LARGE (413)
- INVALID_MODE (400), INVALID_FILENAME (400), MISSING_CONTENT (400), INVALID_JSON (400), APPEND_CONFLICT (409), FILE_NOT_FOUND (404), FILE_LIMIT (403), FILE_TOO_LARGE (413), DISK_QUOTA_EXCEEDED (413)

---

## 6. Minimal Client Usage Example (TypeScript / Fetch)

const SERVER = "https://larinarten.pythonanywhere.com";
const GAME_ID = "my-unique-game";

async function apiPost(path: string, body: Record<string, unknown>) {
  const res = await fetch(SERVER + path + "?gameId=" + encodeURIComponent(GAME_ID), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ gameId: GAME_ID, ...body }),
  });
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error || "Request failed"), { code: data.errorCode, status: res.status });
  return data;
}

// Save leaderboard entry (creates JSON array automatically on first write)
await apiPost("/api/files/write", {
  fileName: "leaderboard.json",
  mode: "append",
  asArray: true,
  maxItems: 100,
  content: { name: "Player", score: 1234, ts: Date.now() },
});

// Read file back
const lb = await fetch(SERVER + "/api/files/leaderboard.json?gameId=" + encodeURIComponent(GAME_ID)).then(r => r.json());
"""

def _load_config():
 if not os.path.exists(CONFIG_PATH):
  try:
   with open(CONFIG_PATH,'w',encoding='utf-8') as f:
    json.dump(DEFAULT_CONFIG,f,ensure_ascii=False,indent=2)
   try:os.chmod(CONFIG_PATH,0o600)
   except OSError:pass
  except OSError:
   pass
  return dict(DEFAULT_CONFIG)
 try:
  with open(CONFIG_PATH,'r',encoding='utf-8') as f:
   raw=json.load(f)
  if isinstance(raw,dict):
   merged=dict(DEFAULT_CONFIG);merged.update(raw);return merged
 except Exception:
  pass
 return dict(DEFAULT_CONFIG)

def _ensure_ai_instructions():
 if not os.path.exists(AI_DOC_PATH):
  try:
   with open(AI_DOC_PATH,'w',encoding='utf-8') as f:
    f.write(AI_INSTRUCTIONS_TEXT)
  except OSError:
   pass

_CFG=_load_config()
_ensure_ai_instructions()

def _list_setting(name,default=()):
 raw_env=os.environ.get(name,'').strip()
 if raw_env:
  return tuple(dict.fromkeys(x.strip() for x in raw_env.split(',') if x.strip()))
 val=_CFG.get(name,list(default))
 if isinstance(val,str):
  return tuple(dict.fromkeys(x.strip() for x in val.split(',') if x.strip()))
 if isinstance(val,list):
  return tuple(dict.fromkeys(str(x).strip() for x in val if str(x).strip()))
 return tuple(default)

def _str_setting(name):
 raw_env=os.environ.get(name,'').strip()
 if raw_env:return raw_env
 val=_CFG.get(name,'')
 return str(val).strip() if val is not None else ''

def _norm_slug(raw):
 if not raw:return''
 c=re.sub(r'[^a-zA-Z0-9._-]','-',str(raw).strip().lower()).strip('.-')[:64]
 return''if not c or'..'in c else c

def _norm_origin(raw):
 return str(raw or'').strip().rstrip('/').lower()

BLOCKED_FILE_GAMES=frozenset(filter(None,(_norm_slug(x) for x in _list_setting('NOT_ALLOWED_FILE_GAMES'))))
BLOCKED_ROOM_GAMES=frozenset(filter(None,(_norm_slug(x) for x in _list_setting('NOT_ALLOWED_ROOM_GAMES'))))
BLOCKED_ORIGINS=frozenset(filter(None,(_norm_origin(x) for x in _list_setting('NOT_ALLOWED_ORIGINS'))))
STORAGE_TOKEN=_str_setting('STORAGE_TOKEN')
ADMIN_TOKEN=_str_setting('ADMIN_TOKEN')

app=Flask(__name__)
app.config['MAX_CONTENT_LENGTH']=1024*1024
R=app.route
CORS_HEADERS='Content-Type,Authorization,X-Storage-Token,X-Admin-Token'
CORS_METHODS='GET,POST,OPTIONS,DELETE'

def origin_blocked():
 if not BLOCKED_ORIGINS:return False
 orig=_norm_origin(request.headers.get('Origin',''))
 return bool(orig) and orig in BLOCKED_ORIGINS

@app.before_request
def on_before():
 if origin_blocked():
  return jsonify({"error":"Origin blocked","errorCode":"ORIGIN_BLOCKED"}),403
 if request.method=='OPTIONS':
  return('',204)

@app.after_request
def cors_hdr(r):
 if not origin_blocked():
  h=r.headers
  h['Access-Control-Allow-Origin']='*'
  h['Access-Control-Allow-Methods']=CORS_METHODS
  h['Access-Control-Allow-Headers']=CORS_HEADERS
 return r

rp,pj,isf=os.path.realpath,os.path.join,os.path.isfile
DATA_ROOT=rp(pj(BASE_DIR,'game_data'))
os.makedirs(DATA_ROOT,exist_ok=True)

MAX_BYTES=512*1024
GLOBAL_MAX_BYTES=50*1024*1024
MAX_FILES=100
MAX_ROOMS_TOTAL=100
MAX_ROOMS_PER_GAME=30
MAX_META_BYTES=2048
MAX_SIGNAL_BYTES=16*1024
MAX_SIGNALS_PER_PEER=50
MAX_SIGNALS_GLOBAL=2000
MAX_RATE_KEYS=2000
CLEANUP_INTERVAL=5.0

FILE_RE=re.compile(r'^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}\\.(json|txt)$',re.I)
ROOM_ID_RE=re.compile(r'^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$')

rooms,signals,rate_buckets={},{},{}
last_cleanup=0.0
lock=threading.Lock()

def jd():
 d=request.get_json(force=True,silent=True)
 return d if isinstance(d,dict) else {}

def err(m,c,s=400,**kw):return jsonify({"error":m,"errorCode":c,**kw}),s
def ok(s=200,**kw):return jsonify({"success":True,**kw}),s
def rk(g,r):return f"{g}::{r}"
def sk(g,r,p):return f"{g}::{r}::{p}"

def safe_int(val,default,lo,hi):
 if isinstance(val,bool) or val is None:return default
 try:return max(lo,min(hi,int(val)))
 except (ValueError,TypeError):return default

def json_bytes(obj):
 return len(json.dumps(obj,ensure_ascii=False).encode('utf-8'))

def extract_token(header_name):
 tok=request.headers.get(header_name,'').strip()
 if tok:return tok
 auth=request.headers.get('Authorization','').strip()
 if auth.lower().startswith('bearer '):return auth[7:].strip()
 return''

def token_matches(expected,header_name):
 if not expected:return False
 supplied=extract_token(header_name)
 return bool(supplied) and hmac.compare_digest(supplied,expected)

def is_admin():
 return token_matches(ADMIN_TOKEN,'X-Admin-Token')

def check_file_access(g):
 if STORAGE_TOKEN and not token_matches(STORAGE_TOKEN,'X-Storage-Token'):
  return err("Unauthorized","UNAUTHORIZED",401)
 if g in BLOCKED_FILE_GAMES:
  return err("File storage is blocked for this gameId","GAME_NOT_ALLOWED",403)
 return None

def room_game_allowed(g):
 return g not in BLOCKED_ROOM_GAMES

def client_ip():
 xff=request.headers.get('X-Forwarded-For','').strip()
 if xff:return xff.split(',',1)[0].strip()[:64] or 'unknown'
 return str(request.remote_addr or 'unknown')[:64]

def check_rate(bucket,limit,window=60):
 now=time.time()
 key=f"{bucket}:{client_ip()}"
 cutoff=now-window
 with lock:
  cleanup_unlocked(now)
  if key not in rate_buckets and len(rate_buckets)>=MAX_RATE_KEYS:
   return err("Server busy, try again shortly","RATE_LIMITED",429)
  hits=[ts for ts in rate_buckets.get(key,[]) if ts>cutoff]
  if len(hits)>=limit:
   rate_buckets[key]=hits
   return err("Too many requests","RATE_LIMITED",429)
  hits.append(now)
  rate_buckets[key]=hits
 return None

def gid_of(d=None):
 a=request.args
 raw=a.get('gameId')or a.get('appId')or(d.get('gameId')or d.get('appId')if isinstance(d,dict)else None)
 if not raw:return'default'
 c=_norm_slug(raw)
 return c or'default'

def fn_of(d=None):
 a=request.args
 return a.get('fileName')or a.get('file')or(d.get('fileName')or d.get('file')or d.get('name')if isinstance(d,dict)else None)

def safe_file(gid,raw):
 n=str(raw or'').strip()
 if not n or'..'in n or not FILE_RE.match(n):return None,None,None
 gd=rp(pj(DATA_ROOT,gid))
 if not gd.startswith(DATA_ROOT+os.sep):return None,None,None
 fp=rp(pj(gd,n))
 if not fp.startswith(gd+os.sep):return None,None,None
 return gd,fp,n.rsplit('.',1)[1].lower()

def dir_size_bytes(root):
 total=0
 for dp,_,fns in os.walk(root,followlinks=False):
  for fn in fns:
   fp=pj(dp,fn)
   try:
    if isf(fp) and not os.path.islink(fp):total+=os.path.getsize(fp)
   except OSError:
    pass
 return total

def pver(v):
 pts=[]
 for p in str(v or'1.0.0').strip().lstrip('vV').split('.'):
  try:pts.append(int(p))
  except ValueError:pts.append(0)
 while len(pts)<3:pts.append(0)
 return tuple(pts)

def cleanup_unlocked(now=None,force=False):
 global last_cleanup
 if now is None:now=time.time()
 if not force and (now-last_cleanup)<CLEANUP_INTERVAL:return
 last_cleanup=now
 for k in list(rooms):
  rm=rooms[k];g,r=rm.get('gameId','default'),rm.get('id','')
  act={p:d for p,d in rm['players'].items()if now-d.get('lastSeen',now)<60}
  for p in set(rm['players'])-set(act):signals.pop(sk(g,r,p),None)
  rm['players']=act
  if act and rm.get('hostId')not in act:
   nh=next(iter(act));rm['hostId'],rm['hostName']=nh,act[nh].get('name','Host')
  if not act and now-rm.get('createdAt',now)>90:
   rooms.pop(k,None)
   prefix=f"{g}::{r}::"
   for x in[x for x in signals if x.startswith(prefix)]:signals.pop(x,None)
 for x in list(signals):
  kept=[s for s in signals[x]if now-s.get('timestamp',now)<90]
  if kept:signals[x]=kept
  else:signals.pop(x,None)
 rcut=now-120
 for rk_ip in list(rate_buckets):
  kept=[ts for ts in rate_buckets[rk_ip] if ts>rcut]
  if kept:rate_buckets[rk_ip]=kept
  else:rate_buckets.pop(rk_ip,None)

def ser(r,now):
 g=r.get;cd=g('cycleDurationSeconds',300)
 rem=max(0,int(cd-((now-g('createdAt',now))%cd)))if cd>0 else 0
 return{"id":g('id',''),"gameId":g('gameId','default'),"name":g('name','P2P Room'),"hostId":g('hostId',''),"hostName":g('hostName','Host'),"version":g('version','1.0.0'),"playerCount":len(g('players',{})),"maxPlayers":g('maxPlayers',12),"cycleDurationSeconds":cd,"cycleRemainingSeconds":rem,"createdAt":int(g('createdAt',now)*1000),"friendlyFire":g('friendlyFire',True),"meta":g('meta',{})}

@R('/')
def home():
 payload={"status":"online","service":"Universal Multi-Game WebRTC & Storage Server","version":"2.2.0"}
 if is_admin():
  with lock:
   now=time.time();cleanup_unlocked(now)
   payload["active_rooms"]=len(rooms)
   payload["active_games"]=sorted({r.get('gameId','default')for r in rooms.values()})
 return jsonify(payload)

@R('/api/status')
def status():
 has_g=bool(request.args.get('gameId')or request.args.get('appId'))
 g=gid_of()if has_g else None
 admin=is_admin()
 with lock:
  now=time.time();cleanup_unlocked(now)
  cnt=sum(1 for r in rooms.values()if r.get('gameId')==g)if g else None
  out={"online":True,"gameId":g,"serverTime":int(now*1000)}
  if g is not None:out["roomsCount"]=cnt
  if admin:
   out["totalRoomsCount"]=len(rooms)
   out["activeGamesCount"]=len({r.get('gameId','default')for r in rooms.values()})
 return jsonify(out)

@R('/api/rooms',methods=['GET','POST'])
def handle_rooms():
 if request.method=='GET':
  all_g=request.args.get('all')=='1'or request.args.get('gameId')=='*'
  if all_g and not is_admin():
   return err("Admin access required","FORBIDDEN",403)
  g=None if all_g else gid_of()
  if g is not None and not room_game_allowed(g):
   return err("Game not allowed","GAME_NOT_ALLOWED",403)
  with lock:
   now=time.time();cleanup_unlocked(now)
   return jsonify([ser(r,now)for r in rooms.values()if all_g or r.get('gameId','default')==g])

 rl=check_rate('room_create',15,60)
 if rl:return rl

 d=jd();dg=d.get;g=gid_of(d)
 if not room_game_allowed(g):
  return err("Game not allowed","GAME_NOT_ALLOWED",403)

 raw_rid=dg('id')
 if raw_rid is not None and str(raw_rid).strip()!='':
  rid=str(raw_rid).strip()
  if'..'in rid or not ROOM_ID_RE.match(rid):
   return err("Invalid room id","INVALID_ROOM_ID",400)
 else:
  rid=None

 hid=str(dg('hostId')or'host-1').strip()[:80] or 'host-1'
 hn=str(dg('hostName')or'Host').strip()[:64] or 'Host'
 ver=str(dg('version','1.0.0')).strip().lstrip('vV')[:32] or '1.0.0'
 meta=dg('meta')if isinstance(dg('meta'),dict)else{}
 pmeta=dg('playerMeta')if isinstance(dg('playerMeta'),dict)else{}
 if json_bytes(meta)>MAX_META_BYTES or json_bytes(pmeta)>MAX_META_BYTES:
  return err("Metadata exceeds 2KB limit","METADATA_TOO_LARGE",413)

 cycle_dur=safe_int(dg('cycleDurationSeconds'),300,0,86400)
 max_players=safe_int(dg('maxPlayers'),12,1,64)
 friendly=bool(dg('friendlyFire',True))

 with lock:
  now=time.time();cleanup_unlocked(now)
  if len(rooms)>=MAX_ROOMS_TOTAL:
   return err("Server room limit reached","ROOM_LIMIT_REACHED",429)
  if sum(1 for rm in rooms.values()if rm.get('gameId')==g)>=MAX_ROOMS_PER_GAME:
   return err("Game room limit reached","GAME_ROOM_LIMIT_REACHED",429)
  if rid is None:
   for _ in range(16):
    cand=f"ROOM-{secrets.token_hex(3).upper()}"
    if rk(g,cand) not in rooms:rid=cand;break
   if rid is None:return err("Could not allocate room id","ROOM_ID_EXHAUSTED",503)
  k=rk(g,rid)
  if k in rooms:
   return err("Room already exists","ROOM_EXISTS",409)
  rname=str(dg('name')or f"Room {rid}").strip()[:120] or f"Room {rid}"
  rooms[k]={"id":rid,"gameId":g,"name":rname,"hostId":hid,"hostName":hn,"version":ver,"cycleDurationSeconds":cycle_dur,"maxPlayers":max_players,"friendlyFire":friendly,"meta":meta,"createdAt":now,"players":{hid:{"id":hid,"name":hn,"meta":pmeta,"lastSeen":now}}}
  return ok(201,room=ser(rooms[k],now))

@R('/api/rooms/<rid>/join',methods=['POST'])
def join_room(rid):
 rl=check_rate('room_join',30,60)
 if rl:return rl
 d=jd();g=gid_of(d)
 if not room_game_allowed(g):
  return err("Game not allowed","GAME_NOT_ALLOWED",403)
 pid_raw=d.get('playerId')
 if not isinstance(pid_raw,str) or not pid_raw.strip():
  return err("playerId required","MISSING_PLAYER_ID")
 pid=pid_raw.strip()[:80]
 pn=str(d.get('playerName')or'Player').strip()[:64] or 'Player'
 pm=d.get('playerMeta')if isinstance(d.get('playerMeta'),dict)else(d.get('meta')if isinstance(d.get('meta'),dict)else{})
 if json_bytes(pm)>MAX_META_BYTES:
  return err("playerMeta exceeds 2KB limit","METADATA_TOO_LARGE",413)
 cv=str(d.get('clientVersion','')).strip().lstrip('vV')[:32]
 with lock:
  now=time.time();cleanup_unlocked(now)
  rm=rooms.get(rk(g,rid))
  if not rm:return err("Room not found","ROOM_NOT_FOUND",404)
  rv=str(rm.get('version','1.0.0')).lstrip('vV')
  if cv and pver(cv)<pver(rv):return err(f"Outdated v{cv}, need v{rv}","VERSION_OUTDATED",426,requiredVersion=rv)
  if len(rm['players'])>=rm.get('maxPlayers',12)and pid not in rm['players']:return err("Room full","ROOM_FULL",403)
  rm['players'][pid]={"id":pid,"name":pn,"meta":pm,"lastSeen":now}
  cd=rm.get('cycleDurationSeconds',300);rem=max(0,int(cd-((now-rm['createdAt'])%cd)))if cd>0 else 0
  return ok(gameId=g,roomId=rid,roomName=rm['name'],roomVersion=rv,hostId=rm['hostId'],meta=rm.get('meta',{}),cycleRemainingSeconds=rem,peers=[{"id":k,"name":p["name"],"meta":p.get("meta",{})}for k,p in rm['players'].items()if k!=pid])

@R('/api/rooms/<rid>/leave',methods=['POST'])
def leave_room(rid):
 d=jd();g=gid_of(d);pid=d.get('playerId')or request.args.get('playerId')
 with lock:
  rm=rooms.get(rk(g,rid))
  if rm and pid in rm['players']:
   rm['players'].pop(pid,None);signals.pop(sk(g,rid,pid),None)
   if rm['hostId']==pid and rm['players']:
    nh=next(iter(rm['players']));rm['hostId'],rm['hostName']=nh,rm['players'][nh]['name']
 return ok()

@R('/api/rooms/<rid>/heartbeat',methods=['POST'])
def heartbeat(rid):
 d=jd();g=gid_of(d);pid=d.get('playerId')
 with lock:
  rm=rooms.get(rk(g,rid))
  if rm and pid in rm['players']:
   rm['players'][pid]['lastSeen']=time.time();return jsonify({"status":"ok"})
 return jsonify({"status":"not_in_room"}),404

@R('/api/rooms/<rid>/signal/send',methods=['POST'])
def send_sig(rid):
 rl=check_rate('signal_send',180,60)
 if rl:return rl
 d=jd();g=gid_of(d)
 if not room_game_allowed(g):
  return err("Game not allowed","GAME_NOT_ALLOWED",403)
 s,t,tp,pl=d.get('senderId'),d.get('targetId'),d.get('type'),d.get('payload')
 if not isinstance(s,str) or not s.strip() or len(s)>80:return err("Invalid senderId","INVALID_SIGNAL")
 if not isinstance(t,str) or not t.strip() or len(t)>80:return err("Invalid targetId","INVALID_SIGNAL")
 if not isinstance(tp,str) or not tp.strip() or len(tp)>32:return err("Invalid signal type","INVALID_SIGNAL")
 if pl is None:return err("Invalid payload","INVALID_SIGNAL")
 try:
  if json_bytes(pl)>MAX_SIGNAL_BYTES:
   return err("Signal payload exceeds 16KB","PAYLOAD_TOO_LARGE",413)
 except (TypeError,ValueError):
  return err("Unserializable payload","INVALID_SIGNAL")
 s,t,tp=s.strip(),t.strip(),tp.strip()
 with lock:
  now=time.time();cleanup_unlocked(now)
  rm=rooms.get(rk(g,rid))
  if not rm:return err("Room not found","ROOM_NOT_FOUND",404)
  if s not in rm['players']:return err("Sender not in room","NOT_IN_ROOM",403)
  if t not in rm['players']:return err("Target not in room","TARGET_NOT_IN_ROOM",404)
  qkey=sk(g,rid,t)
  cur_q=signals.get(qkey,[])
  if len(cur_q)>=MAX_SIGNALS_PER_PEER:
   return err("Target signal queue full","SIGNAL_QUEUE_FULL",429)
  if sum(len(v) for v in signals.values())>=MAX_SIGNALS_GLOBAL:
   return err("Global signal limit reached","SIGNAL_QUOTA_EXCEEDED",429)
  cur_q.append({"senderId":s,"type":tp,"payload":pl,"timestamp":now})
  signals[qkey]=cur_q
  rm['players'][s]['lastSeen']=now
 return ok()

@R('/api/rooms/<rid>/signal/poll/<pid>')
def poll_sig(rid,pid):
 g=gid_of()
 with lock:
  now=time.time();cleanup_unlocked(now)
  rm=rooms.get(rk(g,rid))
  if not rm or pid not in rm['players']:return jsonify([])
  rm['players'][pid]['lastSeen']=now
  return jsonify(signals.pop(sk(g,rid,pid),[]))

@R('/api/files')
def list_files():
 g=gid_of()
 deny=check_file_access(g)
 if deny:return deny
 gd=rp(pj(DATA_ROOT,g))
 if not gd.startswith(DATA_ROOT+os.sep)or not os.path.isdir(gd):return jsonify({"gameId":g,"files":[]})
 out=[]
 with lock:
  for e in sorted(os.listdir(gd)):
   if not FILE_RE.match(e):continue
   fp=rp(pj(gd,e))
   if fp.startswith(gd+os.sep)and isf(fp):
    st=os.stat(fp);out.append({"fileName":e,"ext":e.rsplit('.',1)[1].lower(),"size":st.st_size,"updatedAt":int(st.st_mtime*1000)})
 return jsonify({"gameId":g,"files":out})

@R('/api/files/write',methods=['POST'])
def write_file():
 rl=check_rate('file_write',60,60)
 if rl:return rl
 d=jd();g=gid_of(d)
 deny=check_file_access(g)
 if deny:return deny
 mode=str(d.get('mode')or'overwrite').strip().lower()
 if mode not in('overwrite','append'):return err("mode must be overwrite/append","INVALID_MODE")
 gd,fp,ext=safe_file(g,fn_of(d))
 if not fp:return err("Only safe .json/.txt allowed","INVALID_FILENAME")
 if'content'not in d:return err("content required","MISSING_CONTENT")
 content=d['content']
 max_items=safe_int(d.get('maxItems'),1000,1,5000)
 with lock:
  os.makedirs(gd,exist_ok=True);exists=isf(fp)
  if not exists and sum(1 for f in os.listdir(gd)if FILE_RE.match(f))>=MAX_FILES:return err("File limit reached","FILE_LIMIT",403)
  if ext=='json':
   if isinstance(content,str):
    try:parsed=json.loads(content)
    except Exception:return err("Invalid JSON","INVALID_JSON")
   else:parsed=content
   if mode=='append'and exists:
    try:
     with open(fp,'r',encoding='utf-8')as f:cur=json.load(f)
    except Exception:cur=[]
    if isinstance(cur,list):
     cur.extend(parsed if isinstance(parsed,list)else[parsed])
     final=cur[-max_items:]
    elif isinstance(cur,dict)and isinstance(parsed,dict):cur.update(parsed);final=cur
    else:return err("Append conflict","APPEND_CONFLICT",409)
   elif mode=='append'and(not isinstance(parsed,(list,dict))or(isinstance(parsed,dict)and d.get('asArray'))):final=[parsed]
   else:final=parsed
   try:txt=json.dumps(final,ensure_ascii=False,indent=2)
   except (TypeError,ValueError):return err("Invalid JSON content","INVALID_JSON")
  else:
   pc=content if isinstance(content,str)else json.dumps(content,ensure_ascii=False)
   if mode=='append'and exists:
    with open(fp,'r',encoding='utf-8')as f:prev=f.read()
    txt=prev+(''if(not prev or prev.endswith('\\n')or pc.startswith('\\n'))else'\\n')+pc
   else:txt=pc
  enc=txt.encode('utf-8')
  if len(enc)>MAX_BYTES:return err("File >512KB","FILE_TOO_LARGE",413)
  old_size=os.path.getsize(fp) if exists else 0
  if dir_size_bytes(DATA_ROOT)-old_size+len(enc)>GLOBAL_MAX_BYTES:
   return err("Global storage quota exceeded (50MB)","DISK_QUOTA_EXCEEDED",413)
  tmp=f"{fp}.tmp-{os.getpid()}-{threading.get_ident()}"
  try:
   with open(tmp,'wb')as f:f.write(enc)
   os.replace(tmp,fp)
  except Exception:
   try:
    if os.path.exists(tmp):os.remove(tmp)
   except OSError:pass
   raise
 return ok(200 if exists else 201,gameId=g,fileName=os.path.basename(fp),ext=ext,mode=mode,size=len(enc))

def _read_res(g,name):
 deny=check_file_access(g)
 if deny:return deny
 _,fp,ext=safe_file(g,name)
 if not fp:return err("Invalid filename","INVALID_FILENAME")
 with lock:
  if not isf(fp):return err("File not found","FILE_NOT_FOUND",404)
  with open(fp,'r',encoding='utf-8')as f:raw=f.read()
  st=os.stat(fp)
 if ext=='json':
  try:c=json.loads(raw)
  except Exception:c=raw
 else:c=raw
 return ok(gameId=g,fileName=os.path.basename(fp),ext=ext,size=st.st_size,updatedAt=int(st.st_mtime*1000),content=c)

def _del_res(g,name):
 rl=check_rate('file_delete',30,60)
 if rl:return rl
 deny=check_file_access(g)
 if deny:return deny
 _,fp,_=safe_file(g,name)
 if not fp:return err("Invalid filename","INVALID_FILENAME")
 with lock:
  if not isf(fp):return err("File not found","FILE_NOT_FOUND",404)
  os.remove(fp)
 return ok(gameId=g,deleted=os.path.basename(fp))

@R('/api/files/read',methods=['GET','POST'])
def read_file():
 d=jd()if request.method=='POST'else{}
 return _read_res(gid_of(d),fn_of(d))

@R('/api/files/delete',methods=['POST'])
def del_file():
 d=jd();return _del_res(gid_of(d),fn_of(d))

@R('/api/files/<file_name>',methods=['GET','DELETE'])
def single_file(file_name):
 g=gid_of()
 return _read_res(g,file_name)if request.method=='GET'else _del_res(g,file_name)

if __name__=='__main__':
 app.run(host='0.0.0.0',port=5000,debug=False)
`;
