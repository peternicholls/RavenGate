#!/usr/bin/env python3
"""Synthetic local PHP-FPM H1 probe; no application or production data."""
import argparse
import concurrent.futures
import http.client
import json
import statistics
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

BASE = 'http://127.0.0.1:8765'

def request(path, data=None, timeout=5):
    body = None if data is None else json.dumps(data).encode()
    headers = {'Content-Type':'application/json'} if body else {}
    req = urllib.request.Request(BASE + path, data=body, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status, r.read(), r.headers

def stream(sid, user, cursor=0, timeout=65):
    q = urllib.parse.urlencode({'sid':sid,'user':user,'cursor':cursor})
    req = urllib.request.Request(BASE + '/sse?' + q, headers={'Accept':'text/event-stream'})
    return urllib.request.urlopen(req, timeout=timeout)

def smoke():
    status, body, _ = request('/health')
    assert status == 200 and json.loads(body)['ok']
    sid='smoke_'+uuid.uuid4().hex[:8]
    status, body, _ = request('/publish', {'sid':sid,'at_ns':str(time.time_ns()),'msg_id':'smoke-1'})
    assert json.loads(body)['id'] == 1
    status, body, _ = request('/poll?sid='+sid+'&cursor=0&wait=1')
    assert json.loads(body)['event']['id'] == 1
    status, body, _ = request('/fpm-status?json')
    stat=json.loads(body)
    print('health=PASS php='+json.loads(request('/health')[1])['php'], 'fpm_total='+str(stat.get('total processes')))
    print('publish/poll=PASS event_id=1')
    # Verify SSE event delivery and replacement semantics.
    sid='replace_'+uuid.uuid4().hex[:8]
    ready=threading.Event(); result=[]
    def old_stream():
        with stream(sid,'sender') as resp:
            ready.set()
            while True:
                line=resp.readline().decode(errors='replace')
                if not line: break
                if line.startswith('event: replaced'):
                    result.append('replaced')
                    break
        # Simulate transparent fallback to the identical long-poll event contract.
        status, body, _ = request('/poll?sid='+sid+'&cursor=0&wait=2')
        result.append('poll:'+str(json.loads(body).get('event',{}).get('id','none')))
    th=threading.Thread(target=old_stream,daemon=True); th.start(); assert ready.wait(3)
    time.sleep(.2)
    with stream(sid,'sender'):
        time.sleep(.2)
        request('/publish', {'sid':sid,'at_ns':str(time.time_ns()),'msg_id':'fallback-1'})
    th.join(4)
    assert result==['replaced','poll:1'],result
    print('SSE replacement and long-poll fallback=PASS')
    # Bounded journal stale-cursor behavior.
    sid='stale_'+uuid.uuid4().hex[:8]
    for n in range(202): request('/publish', {'sid':sid,'at_ns':str(time.time_ns()),'msg_id':f'm{n}'})
    try: request('/poll?sid='+sid+'&cursor=1&wait=1')
    except urllib.error.HTTPError as e:
        assert e.code==409 and json.loads(e.read())['type']=='resync'
        print('expired cursor=PASS explicit_resync')
    else: raise AssertionError('expired cursor did not require resync')

def load(carrier, streams, seconds):
    stop=threading.Event(); lock=threading.Lock()
    latencies=[]; probe_times=[]; seen={}; gaps=[]; errors=[]; active=[]; stop_reason=[]
    shares=[f'h1_{uuid.uuid4().hex[:8]}' for _ in range(max(1,streams//2))]
    clients=[]
    for i in range(streams):
        sid=shares[i//2] if streams>1 else shares[0]
        clients.append((sid,f'user{i}'))
    def publisher(sid):
        seq=0
        while not stop.is_set():
            seq+=1
            try:
                _,body,_=request('/publish', {'sid':sid,'at_ns':str(time.time_ns()),'msg_id':f'{sid}-{seq}'},timeout=3)
                time.sleep(max(0,5-(time.monotonic()%5)))
            except Exception as e:
                with lock: errors.append('publisher:'+type(e).__name__)
                time.sleep(1)
    def consume(sid,user):
        cursor=0; expected=1
        while not stop.is_set():
            try:
                if carrier=='poll':
                    _,body,_=request('/poll?'+urllib.parse.urlencode({'sid':sid,'cursor':cursor,'wait':8}),timeout=10)
                    data=json.loads(body)
                    event=data.get('event')
                    if event:
                        eid=int(event['id'])
                        with lock:
                            if eid in seen.setdefault((sid,user),set()): errors.append('duplicate:'+user)
                            seen[(sid,user)].add(eid)
                            if eid>expected: gaps.append(f'{user}:{expected}-{eid-1}')
                            expected=eid+1
                            sent=int(event['at_ns'] or '0')
                            if sent: latencies.append((time.time_ns()-sent)/1e9)
                        cursor=eid
                else:
                    with stream(sid,user,cursor,timeout=65) as resp:
                        while not stop.is_set():
                            line=resp.readline().decode(errors='replace')
                            if not line: break
                            if line.startswith('id: '): cursor=int(line[4:].strip())
                            elif line.startswith('data: '):
                                try: event=json.loads(line[6:])
                                except Exception: continue
                                if 'id' not in event:
                                    with lock: stop_reason.append('control-event:'+user)
                                    continue
                                eid=int(event['id'])
                                with lock:
                                    if eid in seen.setdefault((sid,user),set()): errors.append('duplicate:'+user)
                                    seen[(sid,user)].add(eid)
                                    if eid>expected: gaps.append(f'{user}:{expected}-{eid-1}')
                                    expected=eid+1
                                    sent=int(event['at_ns'] or '0')
                                    if sent: latencies.append((time.time_ns()-sent)/1e9)
                            elif line.startswith('event: resync'):
                                with lock: stop_reason.append('resync:'+user)
                                break
            except Exception as e:
                if not stop.is_set():
                    with lock: errors.append('consumer:'+type(e).__name__+':'+str(e))
                    time.sleep(.2)
    def probe_worker():
        while not stop.is_set():
            for _ in range(streams):
                t=time.perf_counter()
                try:
                    request('/health',timeout=2)
                    with lock: probe_times.append(time.perf_counter()-t)
                except Exception as e:
                    with lock: errors.append('probe:'+type(e).__name__)
            stop.wait(1)
    def status():
        while not stop.is_set():
            try:
                _,body,_=request('/fpm-status?json',timeout=2)
                data=json.loads(body)
                with lock: active.append(int(data.get('active processes',0)))
            except Exception as e:
                with lock: errors.append('status:'+type(e).__name__)
            stop.wait(1)
    threads=[]
    for sid in set(s for s,_ in clients):
        t=threading.Thread(target=publisher,args=(sid,),daemon=True);t.start();threads.append(t)
    for sid,user in clients:
        t=threading.Thread(target=consume,args=(sid,user),daemon=True);t.start();threads.append(t)
    for fn in [probe_worker,status]:
        t=threading.Thread(target=fn,daemon=True);t.start();threads.append(t)
    start=time.time()
    while time.time()-start < seconds:
        print(f'progress {int(time.time()-start)}/{seconds}s streams={streams} carrier={carrier}',flush=True)
        stop.wait(min(30,max(1,seconds-(time.time()-start))))
    stop.set()
    for t in threads: t.join(timeout=2)
    def pct(values,p):
        if not values:return None
        v=sorted(values);return round(v[min(len(v)-1,int((len(v)-1)*p))],3)
    recovery=[]
    for _ in range(5):
        t=time.perf_counter()
        try: request('/health',timeout=2); recovery.append(time.perf_counter()-t)
        except Exception as e: errors.append('recovery:'+type(e).__name__)
    result={'carrier':carrier,'streams':streams,'seconds':seconds,'recovery_probe_p95_s':pct(recovery,.95),'ordinary_count':len(probe_times),'ordinary_p95_s':pct(probe_times,.95),'event_count':len(latencies),'event_p95_s':pct(latencies,.95),'lost_or_duplicate':len(gaps)+sum(x.startswith('duplicate:') for x in errors),'fpm_active_peak':max(active or [0]),'errors':errors[:20],'gaps':gaps[:20]}
    print('RESULT '+json.dumps(result,sort_keys=True))

ap=argparse.ArgumentParser(); ap.add_argument('mode',choices=['smoke','load']); ap.add_argument('--carrier',choices=['sse','poll'],default='sse'); ap.add_argument('--streams',type=int,default=1); ap.add_argument('--seconds',type=int,default=30)
a=ap.parse_args()
if a.mode=='smoke': smoke()
else: load(a.carrier,a.streams,a.seconds)
