"""Read each rendered element's stable slot key with the inspector's own code (no writes)."""
import asyncio,json,sys
from pathlib import Path
from playwright.async_api import async_playwright
OUT=Path('/dev-server/.lovable-tmp/slots');OUT.mkdir(parents=True,exist_ok=True);ROUTES=sys.argv[1:]
JS="""async()=>{const m=await import('/src/features/inspector/inspect-dom.ts');const path=location.pathname;
const es=[...document.querySelectorAll('[data-inspector-source]')].filter(e=>!e.closest('[data-rw-inspector]'));
return es.map(e=>{const fp=e.getAttribute('data-inspector-source');const a=m.stableAnchor(e);return {fp,tag:e.tagName.toLowerCase(),key:m.stableElementKey(path,a),text:(e.textContent||'').trim().slice(0,40)}})}"""
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True);c=await b.new_context();page=await c.new_page();page.set_default_timeout(60000)
  await page.goto('http://localhost:8080/auth?__site=challenged',wait_until='domcontentloaded')
  await page.get_by_role('button',name='核对者登录 / Proofreader sign in',exact=True).click(timeout=90000);await page.wait_for_url('**/dashboard**',timeout=90000)
  for r in ROUTES:
   if (OUT/(r.replace('/','_').replace('?','~')+'.json')).exists(): continue
   try:
    await page.goto('http://localhost:8080'+r,wait_until='domcontentloaded');await page.wait_for_timeout(7000)
    rows=await page.evaluate(JS);name=r.replace('/','_').replace('?','~')
    (OUT/f'{name}.json').write_text(json.dumps({'route':r,'path':await page.evaluate('location.pathname'),'rows':rows},ensure_ascii=False));print(r,len(rows),flush=True)
   except Exception as e: print('fail',r,str(e)[:200],flush=True)
  await b.close()
asyncio.run(main())
