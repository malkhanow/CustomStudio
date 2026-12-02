#!/usr/bin/env python3
"""Install the website intake alongside an existing FARA VPS.
Run as root, with fara_orders.py beside this file. No credentials printed.
"""
import json
import os
import shutil
import subprocess as sp
import sys
import tempfile
import time
from pathlib import Path

BASE = Path("/opt/fara/website-orders")
SRC = Path(__file__).resolve().with_name("fara_orders.py")
BACKEND = "fara-vps-backend-1"
CADDY = "fara-vps-https-1"
SERVICE = "fara-website-orders"
TARGET = "/etc/caddy/Caddyfile"
DOMAIN = "z53806.adman.cloud"
PREFIX = "DOTORM_DATABASES_POSTGRES__FARA__"

def run(args, **kw):
    return sp.run(args, check=True, **kw)

def output(args):
    return sp.check_output(args, text=True).strip()

def inspect(name):
    return json.loads(output(["docker","inspect",name]))[0]

def http(path, extra=()):
    return output(["curl","--noproxy","*","-sS","--max-time","15",
        "--resolve",DOMAIN+":443:127.0.0.1",*extra,"-o","/dev/null",
        "-w","%{http_code}","https://"+DOMAIN+path])

def write_private(p, data):
    with p.open("wb") as f:
        os.chmod(p,0o600)
        f.write(data)

def main():
    if os.geteuid()!=0 or not SRC.is_file():
        raise RuntimeError("Run as root with source file")
    if sp.run(["docker","inspect",SERVICE],stdout=sp.DEVNULL,stderr=sp.DEVNULL).returncode==0:
        raise RuntimeError("Receiver container already exists; refusing to replace")
    be, ca = inspect(BACKEND), inspect(CADDY)
    if not be["State"]["Running"] or not ca["State"]["Running"]:
        raise RuntimeError("CRM not running")
    common=set(be["NetworkSettings"]["Networks"]) & set(ca["NetworkSettings"]["Networks"])
    if len(common)!=1:
        raise RuntimeError("Expected one shared network")
    net=common.pop()
    fs=[m for m in be["Mounts"] if m["Destination"]=="/app/filestore" and m["RW"]]
    if len(fs)!=1 or fs[0]["Type"] not in ("bind","volume"):
        raise RuntimeError("Expected writable FARA filestore mount")
    mount=fs[0]
    source=mount["Name"] if mount["Type"]=="volume" else mount["Source"]
    filearg="type="+mount["Type"]+",source="+source+",target=/app/filestore"
    paths=[]
    for m in ca["Mounts"]:
        d=m["Destination"].rstrip("/")
        if m["Type"]=="bind" and (TARGET==d or TARGET.startswith(d+"/")):
            paths.append((len(d),Path(m["Source"]+TARGET[len(d):])))
    if not paths:
        raise RuntimeError("Caddyfile bind mount not found")
    cpath=max(paths,key=lambda v:v[0])[1]
    old=cpath.read_bytes()
    if old!=sp.check_output(["docker","exec",CADDY,"cat",TARGET]):
        raise RuntimeError("Caddyfile mount mismatch")
    config=old.decode("utf-8")
    line="    reverse_proxy frontend:80"
    if config.count(line)!=1 or "/api/site-orders" in config:
        raise RuntimeError("Unexpected Caddy configuration")
    new=config.replace(line,"    handle /api/site-orders {\n        reverse_proxy "+SERVICE+":8091\n    }\n"+line,1).encode()
    if http("/")!="200" or http("/api/chats/1/salesmanager") not in ("401","403"):
        raise RuntimeError("Existing CRM baseline check failed")
    BASE.mkdir(mode=0o700,parents=True,exist_ok=True)
    os.chmod(BASE,0o700)
    env=dict(x.split("=",1) for x in be["Config"]["Env"] if "=" in x)
    keys=[PREFIX+x for x in ("HOST","USER","PASSWORD","DATABASE")]
    if any(k not in env or "\n" in env[k] or "\r" in env[k] for k in keys):
        raise RuntimeError("Database configuration missing")
    envfile=BASE/"db.env"
    write_private(envfile,("\n".join(k+"="+env[k] for k in keys)+"\n").encode())
    dest=BASE/"fara_orders.py"
    write_private(dest,SRC.read_bytes())
    # Same image/user and same filestore as the already-working backend.
    user=be["Config"].get("User")
    if user:
        # Docker daemon can mount a readable source file; DB env stays root-only.
        os.chmod(dest,0o444)
    else:
        os.chmod(dest,0o444)
    args=["docker","run","--network",net,"--env-file",str(envfile),
          "--mount",filearg,"--mount","type=bind,source="+str(dest)+",target=/website/fara_orders.py,readonly",
          "--memory","768m","--pids-limit","128","--cap-drop","ALL",
          "--security-opt","no-new-privileges","--read-only","--tmpfs","/tmp:rw,nosuid,size=32m",
          "--entrypoint","python"]
    if user:
        args+=["--user",user]
    if output(["docker","exec","fara-vps-frontend-1","id","-g","nginx"]) != "101":
        raise RuntimeError("Unexpected nginx group")
    filestore="/app/filestore/website-orders"
    run(["docker","exec","--user","0",BACKEND,"mkdir","-p",filestore])
    run(["docker","exec","--user","0",BACKEND,"chgrp","101",filestore])
    run(["docker","exec","--user","0",BACKEND,"chmod","2750",filestore])
    image=be["Image"]
    run(args+["--rm",image,"-c","import sys, pathlib; assert sys.version_info >= (3,11); compile(pathlib.Path('/website/fara_orders.py').read_bytes(), 'fara_orders.py', 'exec'); import asyncpg,fastapi,uvicorn; print('SOURCE CHECK OK')"])
    run(args+["--rm",image,"/website/fara_orders.py","--check"])
    backup_dir=Path("/opt/fara/rollback")
    backup_dir.mkdir(exist_ok=True)
    backup=Path(tempfile.mkdtemp(prefix="website-",dir=backup_dir))/"Caddyfile"
    write_private(backup,old)
    started=False
    changed=False
    try:
        run(args+["-d","--name",SERVICE,"--restart","unless-stopped",
                  "--log-opt","max-size=5m","--log-opt","max-file=3",
                  image,"/website/fara_orders.py"],stdout=sp.DEVNULL)
        started=True
        for _ in range(20):
            p=sp.run(["docker","exec",SERVICE,"python","-c",
                 "import urllib.request,urllib.error; "
                 "r=urllib.request.Request('http://127.0.0.1:8091/api/site-orders',method='OPTIONS',headers={'Origin':'https://custom-studio.ru','Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type,idempotency-key'}); "
                 "x=urllib.request.urlopen(r,timeout=2); assert x.status==200 and x.headers.get('Access-Control-Allow-Origin')=='https://custom-studio.ru'"],
                 stdout=sp.DEVNULL,stderr=sp.DEVNULL)
            if p.returncode==0:
                break
            time.sleep(2)
        else:
            raise RuntimeError("Receiver failed startup / internal CORS test")
        run(["docker","exec","-i",CADDY,"caddy","validate","--config","-","--adapter","caddyfile"],input=new)
        changed=True
        cpath.write_bytes(new)
        run(["docker","exec",CADDY,"caddy","reload","--config",TARGET,"--adapter","caddyfile"])
        # Test via Caddy, without a real order. Ensure the CRM API is still protected.
        headers=["-X","OPTIONS","-H","Origin: https://custom-studio.ru",
                 "-H","Access-Control-Request-Method: POST",
                 "-H","Access-Control-Request-Headers: content-type,idempotency-key"]
        cors=http("/api/site-orders",headers)
        allow=output(["curl","--noproxy","*","-sS","--max-time","15",
             "--resolve",DOMAIN+":443:127.0.0.1",*headers,"-D","-","-o","/dev/null",
             "https://"+DOMAIN+"/api/site-orders"]).lower()
        home=http("/")
        protected=http("/api/chats/1/salesmanager")
        print("CRM",home,"protected API",protected,"site preflight",cors)
        if home!="200" or protected not in ("401","403") or cors!="200" or "access-control-allow-origin: https://custom-studio.ru" not in allow:
            raise RuntimeError("HTTPS verification failed")
        if http("/api/site-orders",["-X","POST","-H","Content-Type: application/json","--data","{}"])!="403":
            raise RuntimeError("Origin check failed")
    except BaseException:
        if changed:
            cpath.write_bytes(old)
            run(["docker","exec",CADDY,"caddy","reload","--config",TARGET,"--adapter","caddyfile"])
        if started:
            run(["docker","rm","-f",SERVICE],stdout=sp.DEVNULL)
        print("INSTALL STOPPED; original Caddy route restored",flush=True)
        raise
    print("Caddy backup:",backup)
    print("=== WEBSITE RECEIVER READY ===")

if __name__=="__main__":
    try:
        main()
    except Exception as exc:
        # No DB env or request bodies in output.
        print("STOPPED:",type(exc).__name__,str(exc) if isinstance(exc,RuntimeError) else "",flush=True)
        sys.exit(1)
