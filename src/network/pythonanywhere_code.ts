export const PYTHONANYWHERE_FLASK_CODE = `"""
UNIVERSAL MULTI-GAME WebRTC P2P & STORAGE SERVER (v2.1.0) | https://larinarten.pythonanywhere.com
[AI CLIENT SPEC — DO NOT MODIFY SERVER]
- Send ?gameId=<slug> on GET/POST/DELETE and "gameId":"<slug>" in POST JSON (isolated per game).
- P2P: GET /api/status, GET/POST /api/rooms, POST /api/rooms/<rid>/join|leave|heartbeat|signal/send, GET /api/rooms/<rid>/signal/poll/<pid>. ICE: stun:stun.l.google.com:19302, stun1.l.google.com:19302, stun.cloudflare.com:3478. Joining peer sends offers; others answer.
- FILES (.json/.txt <=512KB, <=100/game): GET /api/files?gameId=<id> | GET/POST /api/files/read | GET/DELETE /api/files/<f> | POST /api/files/write {gameId,fileName,content,mode?:"overwrite"|"append",maxItems?,asArray?} | POST /api/files/delete {gameId,fileName}
"""
import os,re,json,time,threading
from flask import Flask,request,jsonify
try:
 from flask_cors import CORS
 has_cors=True
except ImportError:
 has_cors=False

app=Flask(__name__)
R=app.route
if has_cors:
 CORS(app,resources={r"/api/*":{"origins":"*"}})
else:
 @app.after_request
 def cors_hdr(r):
  h=r.headers
  h['Access-Control-Allow-Origin']='*'
  h['Access-Control-Allow-Methods']='GET,POST,OPTIONS,DELETE'
  h['Access-Control-Allow-Headers']='Content-Type,Authorization'
  return r

@app.before_request
def on_opt():
 if request.method=='OPTIONS':return('',204)

rp,pj,isf=os.path.realpath,os.path.join,os.path.isfile
DATA_ROOT=rp(pj(os.path.dirname(os.path.abspath(__file__)),'game_data'))
os.makedirs(DATA_ROOT,exist_ok=True)
MAX_BYTES,MAX_FILES=512*1024,100
FILE_RE=re.compile(r'^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}\\.(json|txt)$',re.I)
rooms,signals,lock={},{},threading.Lock()

def jd():return request.get_json(force=True,silent=True)or{}
def err(m,c,s=400,**kw):return jsonify({"error":m,"errorCode":c,**kw}),s
def ok(s=200,**kw):return jsonify({"success":True,**kw}),s
def rk(g,r):return f"{g}::{r}"
def sk(g,r,p):return f"{g}::{r}::{p}"

def gid_of(d=None):
 a=request.args
 raw=a.get('gameId')or a.get('appId')or(d.get('gameId')or d.get('appId')if isinstance(d,dict)else None)
 if not raw:return'default'
 c=re.sub(r'[^a-zA-Z0-9._-]','-',str(raw).strip().lower()).strip('.-')[:64]
 return'default'if not c or'..'in c else c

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

def pver(v):
 pts=[]
 for p in str(v or'1.0.0').strip().lstrip('vV').split('.'):
  try:pts.append(int(p))
  except ValueError:pts.append(0)
 while len(pts)<3:pts.append(0)
 return tuple(pts)

def cleanup():
 now=time.time()
 for k in list(rooms):
  rm=rooms[k];g,r=rm.get('gameId','default'),rm.get('id','')
  act={p:d for p,d in rm['players'].items()if now-d.get('lastSeen',now)<60}
  for p in set(rm['players'])-set(act):signals.pop(sk(g,r,p),None)
  rm['players']=act
  if act and rm.get('hostId')not in act:
   nh=next(iter(act));rm['hostId'],rm['hostName']=nh,act[nh].get('name','Host')
  if not act and now-rm.get('createdAt',now)>90:
   rooms.pop(k,None)
   for x in[x for x in signals if x.startswith(f"{g}::{r}::")]:signals.pop(x,None)
 for x in list(signals):
  signals[x]=[s for s in signals[x]if now-s.get('timestamp',now)<90]
  if not signals[x]:signals.pop(x,None)

def ser(r,now):
 g=r.get;cd=g('cycleDurationSeconds',300)
 rem=max(0,int(cd-((now-g('createdAt',now))%cd)))if cd>0 else 0
 return{"id":g('id',''),"gameId":g('gameId','default'),"name":g('name','P2P Room'),"hostId":g('hostId',''),"hostName":g('hostName','Host'),"version":g('version','1.0.0'),"playerCount":len(g('players',{})),"maxPlayers":g('maxPlayers',12),"cycleDurationSeconds":cd,"cycleRemainingSeconds":rem,"createdAt":int(g('createdAt',now)*1000),"friendlyFire":g('friendlyFire',True),"meta":g('meta',{})}

@R('/')
def home():
 cleanup()
 return jsonify({"status":"online","service":"Universal Multi-Game WebRTC & Storage Server","version":"2.1.0","active_rooms":len(rooms),"active_games":sorted({r.get('gameId','default')for r in rooms.values()})})

@R('/api/status')
def status():
 cleanup()
 g=gid_of()if(request.args.get('gameId')or request.args.get('appId'))else None
 cnt=sum(1 for r in rooms.values()if r.get('gameId')==g)if g else len(rooms)
 return jsonify({"online":True,"gameId":g,"roomsCount":cnt,"totalRoomsCount":len(rooms),"activeGamesCount":len({r.get('gameId','default')for r in rooms.values()}),"serverTime":int(time.time()*1000)})

@R('/api/rooms',methods=['GET','POST'])
def handle_rooms():
 cleanup()
 if request.method=='GET':
  all_g=request.args.get('all')=='1'or request.args.get('gameId')=='*'
  g,now=(None if all_g else gid_of()),time.time()
  return jsonify([ser(r,now)for r in rooms.values()if all_g or r.get('gameId','default')==g])
 d=jd();dg=d.get;g=gid_of(d);rid=str(dg('id')or f"ROOM-{int(time.time()%100000):04d}").strip()
 hid,hn=str(dg('hostId')or'host-1').strip(),str(dg('hostName')or'Host').strip()
 now=time.time();k=rk(g,rid)
 rooms[k]={"id":rid,"gameId":g,"name":str(dg('name')or f"Room {rid}").strip(),"hostId":hid,"hostName":hn,"version":str(dg('version','1.0.0')).lstrip('vV'),"cycleDurationSeconds":max(0,int(dg('cycleDurationSeconds',300))),"maxPlayers":max(1,min(64,int(dg('maxPlayers',12)))),"friendlyFire":bool(dg('friendlyFire',True)),"meta":dg('meta')if isinstance(dg('meta'),dict)else{},"createdAt":now,"players":{hid:{"id":hid,"name":hn,"meta":dg('playerMeta')if isinstance(dg('playerMeta'),dict)else{},"lastSeen":now}}}
 return ok(201,room=ser(rooms[k],now))

@R('/api/rooms/<rid>/join',methods=['POST'])
def join_room(rid):
 cleanup();d=jd();g=gid_of(d);rm=rooms.get(rk(g,rid))
 if not rm:return err("Room not found","ROOM_NOT_FOUND",404)
 pid,pn=d.get('playerId'),str(d.get('playerName')or'Player').strip()
 if not pid:return err("playerId required","MISSING_PLAYER_ID")
 pm=d.get('playerMeta')if isinstance(d.get('playerMeta'),dict)else(d.get('meta')if isinstance(d.get('meta'),dict)else{})
 cv,rv=str(d.get('clientVersion','')).lstrip('vV'),str(rm.get('version','1.0.0')).lstrip('vV')
 if cv and pver(cv)<pver(rv):return err(f"Outdated v{cv}, need v{rv}","VERSION_OUTDATED",426,requiredVersion=rv)
 if len(rm['players'])>=rm.get('maxPlayers',12)and pid not in rm['players']:return err("Room full","ROOM_FULL",403)
 now=time.time();rm['players'][pid]={"id":pid,"name":pn,"meta":pm,"lastSeen":now}
 cd=rm.get('cycleDurationSeconds',300);rem=max(0,int(cd-((now-rm['createdAt'])%cd)))if cd>0 else 0
 return ok(gameId=g,roomId=rid,roomName=rm['name'],roomVersion=rv,hostId=rm['hostId'],meta=rm.get('meta',{}),cycleRemainingSeconds=rem,peers=[{"id":k,"name":p["name"],"meta":p.get("meta",{})}for k,p in rm['players'].items()if k!=pid])

@R('/api/rooms/<rid>/leave',methods=['POST'])
def leave_room(rid):
 d=jd();g=gid_of(d);pid=d.get('playerId')or request.args.get('playerId');rm=rooms.get(rk(g,rid))
 if rm and pid in rm['players']:
  rm['players'].pop(pid,None);signals.pop(sk(g,rid,pid),None)
  if rm['hostId']==pid and rm['players']:
   nh=next(iter(rm['players']));rm['hostId'],rm['hostName']=nh,rm['players'][nh]['name']
 return ok()

@R('/api/rooms/<rid>/heartbeat',methods=['POST'])
def heartbeat(rid):
 d=jd();rm=rooms.get(rk(gid_of(d),rid));pid=d.get('playerId')
 if rm and pid in rm['players']:
  rm['players'][pid]['lastSeen']=time.time();return jsonify({"status":"ok"})
 return jsonify({"status":"not_in_room"}),404

@R('/api/rooms/<rid>/signal/send',methods=['POST'])
def send_sig(rid):
 d=jd();g,s,t,tp,pl=gid_of(d),d.get('senderId'),d.get('targetId'),d.get('type'),d.get('payload')
 if not s or not t or pl is None:return err("Invalid signal","INVALID_SIGNAL")
 signals.setdefault(sk(g,rid,t),[]).append({"senderId":s,"type":tp,"payload":pl,"timestamp":time.time()})
 return ok()

@R('/api/rooms/<rid>/signal/poll/<pid>')
def poll_sig(rid,pid):
 g=gid_of();rm=rooms.get(rk(g,rid))
 if rm and pid in rm['players']:rm['players'][pid]['lastSeen']=time.time()
 return jsonify(signals.pop(sk(g,rid,pid),[]))

@R('/api/files')
def list_files():
 g=gid_of();gd=rp(pj(DATA_ROOT,g))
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
 d=jd();g=gid_of(d);mode=str(d.get('mode')or'overwrite').strip().lower()
 if mode not in('overwrite','append'):return err("mode must be overwrite/append","INVALID_MODE")
 gd,fp,ext=safe_file(g,fn_of(d))
 if not fp:return err("Only safe .json/.txt allowed","INVALID_FILENAME")
 if'content'not in d:return err("content required","MISSING_CONTENT")
 content=d['content']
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
     final=cur[-max(1,min(5000,int(d.get('maxItems',1000)))):]
    elif isinstance(cur,dict)and isinstance(parsed,dict):cur.update(parsed);final=cur
    else:return err("Append conflict","APPEND_CONFLICT",409)
   elif mode=='append'and(not isinstance(parsed,(list,dict))or(isinstance(parsed,dict)and d.get('asArray'))):final=[parsed]
   else:final=parsed
   txt=json.dumps(final,ensure_ascii=False,indent=2)
  else:
   pc=content if isinstance(content,str)else json.dumps(content,ensure_ascii=False)
   if mode=='append'and exists:
    with open(fp,'r',encoding='utf-8')as f:prev=f.read()
    txt=prev+(''if(not prev or prev.endswith('\\n')or pc.startswith('\\n'))else'\\n')+pc
   else:txt=pc
  enc=txt.encode('utf-8')
  if len(enc)>MAX_BYTES:return err("File >512KB","FILE_TOO_LARGE",413)
  with open(fp,'wb')as f:f.write(enc)
 return ok(200 if exists else 201,gameId=g,fileName=os.path.basename(fp),ext=ext,mode=mode,size=len(enc))

def _read_res(g,name):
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
 app.run(host='0.0.0.0',port=5000,debug=True)
`;
