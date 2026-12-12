"""Custom Studio checkout receiver. Run on a private Docker network with FARA.
No CRM secrets belong in the static website. A receipt means the complete order is committed to the PG inbox; a worker creates the lead.
"""
import asyncio
import base64
import hashlib
import html
import ipaddress
import json
import os
import re
import shutil
import sys
import time
import uuid
from collections import defaultdict, deque
from pathlib import Path
from urllib.parse import quote

import asyncpg
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware

ORIGINS = ["https://custom-studio.ru", "https://www.custom-studio.ru"]
MAX = 32 * 1024 * 1024
ROOT = Path("/app/filestore/website-orders")
# Nginx (gid 101) serves files only through the authenticated internal redirect.
os.umask(0o027)

def check_filestore():
    info = ROOT.stat()
    if info.st_gid != 101 or (info.st_mode & 0o7777) != 0o2750:
        raise RuntimeError("Website filestore must have gid 101 and mode 2750")
KEY = re.compile(r"[a-f0-9]{64}\Z")
CATALOG = re.compile(r"uploads/(?:[\w -]+/)*[\w -]+\.[a-z0-9]+\Z")
DATA = re.compile(r"data:[^,\r\n]{0,160};base64,([A-Za-z0-9+/]*={0,2})\Z")
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(CORSMiddleware, allow_origins=ORIGINS,
                   allow_methods=["POST"], allow_headers=["Content-Type", "Idempotency-Key"])
pool = None
worker = None
slots = asyncio.Semaphore(3)
rates = defaultdict(deque)
global_rate = deque()

def db_config():
    prefix = "DOTORM_DATABASES_POSTGRES__FARA__"
    return {k: os.environ[prefix+k.upper()] for k in ("host", "user", "password", "database")}

def short(x, n):
    return isinstance(x, str) and 0 < len(x.strip()) <= n and len(x) <= n and "\x00" not in x

def parse(raw):
    order = json.loads(raw.decode("utf-8"))
    if not isinstance(order, dict) or not short(order.get("name"), 255) or not short(order.get("contact"), 255):
        raise ValueError("contact")
    if order.get("source") not in ("home", "cart", "constructor") or type(order.get("total")) is not int or not 0 <= order["total"] <= 1000000000 or type(order.get("unpriced")) is not bool:
        raise ValueError("order")
    items = order.get("items")
    if not isinstance(items, list) or not 1 <= len(items) <= 500:
        raise ValueError("items")
    files, lines = [], []
    for i, item in enumerate(items, 1):
        if not isinstance(item, dict) or not short(item.get("description"), 8192):
            raise ValueError("item")
        lines.append(f"{i}. {item['description']}")
        fs = item.get("files")
        if not isinstance(fs, list) or len(fs) > 8:
            raise ValueError("files")
        for f in fs:
            if not isinstance(f, dict) or not short(f.get("name"), 255) or not isinstance(f.get("src"), str):
                raise ValueError("file")
            name = re.sub(r"[\x00-\x1f\x7f]", "", f["name"].replace("\\", "/").split("/")[-1]).strip()
            name = f"{i}-{name or 'file'}"[:255]
            src = f["src"]
            if CATALOG.fullmatch(src):
                lines.append("Каталог: https://custom-studio.ru/"+quote(src, safe="/"))
            else:
                m = DATA.fullmatch(src)
                if not m:
                    raise ValueError("file format")
                body = base64.b64decode(m.group(1), validate=True)
                if not body:
                    raise ValueError("empty file")
                is_mockup = (
                    order["source"] == "constructor"
                    or (
                        order["source"] == "cart"
                        and item["description"].startswith("Макет: ")
                    )
                )
                file_kind = "preview" if (
                    is_mockup
                    and (f["name"] == "image-1.png" or re.fullmatch(
                        r"preview-(?:front|back|left|right)\.png", f["name"]
                    ))
                    and body.startswith(b"\x89PNG\r\n\x1a\n")
                ) else "source"
                files.append((name, body, file_kind))
                if len(files) > 500:
                    raise ValueError("too many files")
    detail = "\n".join(["Источник: сайт Custom Studio", "Имя: "+order["name"], "Контакт: "+order["contact"],
                        "Форма: "+order["source"], *lines,
                        "Сумма по сайту: "+str(order["total"])+" ₽"+(" (часть позиций по запросу)" if order["unpriced"] else ""),
                        "Стоимость требует подтверждения менеджером."])
    return order, detail, files

async def check_stage(db):
    stage = await db.fetchrow("""SELECT s.name, s.progress, f.name AS funnel
        FROM lead_stage s JOIN lead_funnel f ON f.id=s.funnel_id
        WHERE s.id=1 AND f.id=1 AND s.active AND f.active""")
    if not stage:
        raise RuntimeError("Manager stage 1 / funnel 1 missing")
    return stage

def file_type(body):
    if body.startswith(b"\xff\xd8\xff"):
        return "jpg", "image/jpeg"
    if body.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png", "image/png"
    if body[:4] == b"RIFF" and body[8:12] == b"WEBP":
        return "webp", "image/webp"
    # Unknown, SVG, HTML, EPS etc. are downloads, never active previews.
    return "bin", "application/octet-stream"

async def insert_order(db, order, detail, files, paths):
    stage = await check_stage(db)
    if shutil.disk_usage(ROOT).free < 2*1024**3 + sum(len(b) for _, b, _ in files):
        raise RuntimeError("Storage capacity")
    partner = await db.fetchval("""INSERT INTO partners(name,active,user_id,create_datetime,update_datetime)
        VALUES($1,true,1,now(),now()) RETURNING id""", order["name"])
    value = order["contact"]
    if re.fullmatch(r"@[A-Za-z0-9_]{3,64}", value):
        kind, value = "telegram", value.lower()
    elif re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
        kind, value = "email", value.lower()
    elif re.fullmatch(r"[+\d ()-]{7,30}", value):
        kind = "phone"
        try:
            import phonenumbers
            pn = phonenumbers.parse(value, "RU")
            if phonenumbers.is_valid_number(pn):
                value = phonenumbers.format_number(pn, phonenumbers.PhoneNumberFormat.E164)
        except Exception:
            pass
    else:
        kind = None
    if kind:
        ct = await db.fetchval("SELECT id FROM contact_type WHERE name=$1 AND active ORDER BY id LIMIT 1", kind)
        if ct:
            await db.execute("""INSERT INTO contact(name,value,partner_id,contact_type_id,is_primary,active)
                VALUES($1,$2,$3,$4,true,true)""", order["contact"], value, partner, ct)
    rich = "<pre>"+html.escape(detail)+"</pre>"
    lid = await db.fetchval("""INSERT INTO leads(name,order_number,active,type,partner_id,user_id,
        funnel_id,stage_id,progress,order_price,order_comment_html,notes,website,create_datetime,update_datetime)
        SELECT 'Заказ №'||n,n,true,'lead',$1,1,1,1,$2,$3,$4,$5,'https://custom-studio.ru/',now(),now()
        FROM nextval('customstudio_order_number_seq') n RETURNING id""",
        partner, stage["progress"] or 0, order["total"], rich, detail)
    for name, body, file_kind in files:
        suffix, mime = file_type(body)
        path = ROOT/(uuid.uuid4().hex+"."+suffix)
        paths.append(path)
        with path.open("xb") as f:
            os.fchmod(f.fileno(), 0o640)
            if os.fstat(f.fileno()).st_gid != 101:
                raise RuntimeError('Unexpected filestore group')
            f.write(body)
            f.flush()
            os.fsync(f.fileno())
        await db.execute("""INSERT INTO attachments(name,res_model,res_id,public,folder,size,checksum,mimetype,storage_id,
            storage_file_url,show_preview,is_voice,create_datetime,order_file_kind)
            VALUES($1,'leads',$2,false,false,$3,$4,$5,1,$6,$7,false,now(),$8)""",
            name, lid, len(body), hashlib.sha1(body).hexdigest(), mime, str(path), mime.startswith("image/"), file_kind)
    # Flush file directory entries before acknowledging the database transaction.
    fd = os.open(ROOT, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)
    return lid

async def accept(db, key, digest, order, detail, files):
    paths = []
    tx = db.transaction()
    await tx.start()
    try:
        # Serialize intake so retries and aggregate storage limits are deterministic.
        await db.execute("SELECT pg_advisory_xact_lock(82859315003)")
        prev = await db.fetchrow("SELECT digest,lead_id FROM website_orders.receipts WHERE id=$1", key)
        if prev:
            await tx.rollback()
            return (200 if prev["digest"] == digest else 409)
        used = await db.fetchval("""SELECT coalesce(sum(bytes),0) FROM website_orders.receipts
                                  WHERE created_at > now()-interval '24 hours'""")
        size = sum(len(b) for _, b, _ in files)
        if used+size > 512*1024*1024:
            await tx.rollback()
            return 503
        lid = await insert_order(db, order, detail, files, paths)
        await db.execute("INSERT INTO website_orders.receipts(id,digest,lead_id,bytes) VALUES($1,$2,$3,$4)", key,digest,lid,size)
    except BaseException:
        try:
            await tx.rollback()
        finally:
            for path in paths:
                path.unlink(missing_ok=True)
        raise
    # If commit acknowledgement is lost, preserve files. A retry reconciles by key.
    await tx.commit()
    return 201

async def ensure_schema(db):
    await db.execute("""CREATE SCHEMA IF NOT EXISTS website_orders;
    CREATE TABLE IF NOT EXISTS website_orders.receipts(
      id text PRIMARY KEY, digest text NOT NULL, lead_id bigint NOT NULL,
      bytes bigint NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE IF NOT EXISTS website_orders.inbox(
      id text PRIMARY KEY, digest text NOT NULL, payload bytea,
      size bigint NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
      lead_id bigint, delivered_at timestamptz,
      failures integer NOT NULL DEFAULT 0, next_try timestamptz NOT NULL DEFAULT now())""")

@app.on_event("startup")
async def start():
    global pool, worker
    check_filestore()
    pool = await asyncpg.create_pool(**db_config(), min_size=1,max_size=3,command_timeout=60)
    async with pool.acquire() as db:
        await check_stage(db)
        await ensure_schema(db)
    worker = asyncio.create_task(drain())

@app.on_event("shutdown")
async def stop():
    if worker:
        worker.cancel()
        try:
            await worker
        except asyncio.CancelledError:
            pass
    if pool:
        await pool.close()

async def enqueue(db, key, digest, data):
    async with db.transaction():
        await db.execute("SELECT pg_advisory_xact_lock(82859315004)")
        old = await db.fetchval("SELECT digest FROM website_orders.inbox WHERE id=$1",key)
        if old is not None:
            return 200 if old == digest else 409
        budget = await db.fetchval("""SELECT coalesce(sum(size),0) FROM website_orders.inbox
            WHERE payload IS NOT NULL OR created_at > now()-interval '24 hours'""")
        if budget+len(data) > 512*1024*1024 or shutil.disk_usage(ROOT).free < 2*1024**3:
            return 503
        await db.execute("INSERT INTO website_orders.inbox(id,digest,payload,size) VALUES($1,$2,$3,$4)",
                         key,digest,bytes(data),len(data))
    return 201

async def drain():
    while True:
        try:
            async with pool.acquire() as db:
                row = await db.fetchrow("""SELECT id,digest,payload,failures FROM website_orders.inbox
                    WHERE payload IS NOT NULL AND next_try<=now() ORDER BY next_try,created_at LIMIT 1""")
                if row:
                    try:
                        order, detail, files = parse(row["payload"])
                        status = await accept(db,row["id"],row["digest"],order,detail,files)
                        if status not in (200,201):
                            raise RuntimeError("Order not materialized")
                        lid = await db.fetchval("SELECT lead_id FROM website_orders.receipts WHERE id=$1",row["id"])
                        if lid is None:
                            raise RuntimeError("Missing lead receipt")
                        await db.execute("""UPDATE website_orders.inbox SET payload=NULL,lead_id=$2,delivered_at=now()
                            WHERE id=$1""",row["id"],lid)
                    except Exception as exc:
                        delay = min(3600, 5*2**min(row["failures"],10))
                        await db.execute("""UPDATE website_orders.inbox SET failures=failures+1,
                            next_try=now()+$2*interval '1 second' WHERE id=$1""",row["id"],delay)
                        print("queue retry:",type(exc).__name__,getattr(exc,"sqlstate",""),flush=True)
        except Exception as exc:
            print("queue unavailable:",type(exc).__name__,getattr(exc,"sqlstate",""),flush=True)
        await asyncio.sleep(2)

def permitted(req):
    # The only public caller is Caddy; no direct port is published.
    forwarded = req.headers.get("x-forwarded-for", "").split(",")[-1].strip()
    try:
        ip = str(ipaddress.ip_address(forwarded))
    except ValueError:
        ip = "unknown"
    now = time.monotonic()
    for k in list(rates):
        while rates[k] and now-rates[k][0] >= 60:
            rates[k].popleft()
        if not rates[k]:
            del rates[k]
    while global_rate and now-global_rate[0] >= 60:
        global_rate.popleft()
    if len(global_rate)>=60 or len(rates[ip])>=10:
        return False
    global_rate.append(now)
    rates[ip].append(now)
    return True

def response(status, data=None):
    return JSONResponse(data or {}, status_code=status, headers={"Cache-Control":"no-store"})

@app.post("/api/site-orders")
async def receive(req: Request):
    if req.headers.get("origin") not in ORIGINS:
        return response(403)
    if not permitted(req):
        return response(429)
    key = req.headers.get("idempotency-key","")
    if not KEY.fullmatch(key):
        return response(400)
    if req.headers.get("content-type","").split(";")[0].strip().lower() != "application/json":
        return response(415)
    if slots.locked():
        return response(503)
    async with slots:
        try:
            declared = int(req.headers.get("content-length","0"))
            if declared < 0 or declared > MAX:
                return response(413)
            data = bytearray()
            async with asyncio.timeout(180):
                async for chunk in req.stream():
                    if len(data)+len(chunk)>MAX:
                        return response(413)
                    data.extend(chunk)
            digest = hashlib.sha256(data).hexdigest()
            order, detail, files = parse(data)
        except (ValueError, UnicodeError, RecursionError):
            return response(422)
        except (TimeoutError, asyncio.CancelledError):
            return response(408)
        except Exception:
            return response(400)
        try:
            async with pool.acquire(timeout=10) as db:
                status = await enqueue(db,key,digest,data)
            return response(status,{"accepted":True,"id":key} if status in (200,201) else {})
        except Exception as exc:
            # Never log contact data, payload, secrets, or SQL parameters.
            print("order processing failed:",type(exc).__name__,getattr(exc,"sqlstate",""),flush=True)
            return response(503)

async def check():
    global ROOT
    import tempfile
    check_filestore()
    db = await asyncpg.connect(**db_config())
    original = ROOT
    try:
        stage = await check_stage(db)
        with tempfile.TemporaryDirectory(prefix=".check-",dir=ROOT) as temp:
            ROOT = Path(temp)
            tx = db.transaction()
            await tx.start()
            try:
                await ensure_schema(db)
                fixture = {"name":"Website integration check","contact":"@website_integration_check","source":"home","total":1,
                           "unpriced":False,"items":[{"description":"Rollback check","files":[{"name":"check.txt","src":"data:text/plain;base64,YQ=="}]}]}
                raw = json.dumps(fixture).encode()
                key = hashlib.sha256(uuid.uuid4().bytes).hexdigest()
                digest = hashlib.sha256(raw).hexdigest()
                if await enqueue(db,key,digest,raw) != 201 or await enqueue(db,key,digest,raw) != 200:
                    raise RuntimeError("Inbox idempotency")
                if await enqueue(db,key,"0"*64,raw) != 409:
                    raise RuntimeError("Inbox conflict")
                row = await db.fetchrow("SELECT payload FROM website_orders.inbox WHERE id=$1",key)
                order, detail, files = parse(row["payload"])
                if await accept(db,key,digest,order,detail,files) != 201 or await accept(db,key,digest,order,detail,files) != 200:
                    raise RuntimeError("CRM idempotency")
                lid = await db.fetchval("SELECT lead_id FROM website_orders.receipts WHERE id=$1",key)
                att = await db.fetchrow("SELECT storage_file_url FROM attachments WHERE res_model='leads' AND res_id=$1",lid)
                if not att or Path(att[0]).read_bytes() != b"a" or len(list(ROOT.iterdir())) != 1:
                    raise RuntimeError("Attachment check failed")
            finally:
                await tx.rollback()
                ROOT = original
        print("ROLLBACK TEST OK; manager funnel:",stage["funnel"],"; stage:",stage["name"])
    finally:
        await db.close()

if __name__ == "__main__":
    if "--check" in sys.argv:
        asyncio.run(check())
    else:
        import uvicorn
        uvicorn.run(app,host="0.0.0.0",port=8091,access_log=False,proxy_headers=False)
