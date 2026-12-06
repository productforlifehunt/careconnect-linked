"""Click every inspector element on our App pages in Select mode, so the inspector's own recovery moves old line keys to stable slot keys."""
import asyncio,json,sys,time
from pathlib import Path
from playwright.async_api import async_playwright
PROG=Path('/tmp/slot-crawl.json');done=json.loads(PROG.read_text()) if PROG.exists() else {}
ROUTES=sys.argv[1:]
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True);c=await b.new_context(viewport={'width':1280,'height':1800});page=await c.new_page();page.set_default_timeout(30000)
  await page.goto('http://localhost:8080/auth?__site=challenged',wait_until='domcontentloaded')
  await page.get_by_role('button',name='核对者登录 / Proofreader sign in',exact=True).click(timeout=90000)
  await page.wait_for_url('**/dashboard**',timeout=90000)
  for r in ROUTES:
   if done.get(r,{}).get('finished'):continue
   await page.goto('http://localhost:8080'+r,wait_until='domcontentloaded');await page.wait_for_timeout(5000)
   if not await page.get_by_test_id('read-write-inspector-panel').is_visible():
    await page.get_by_role('button',name='读写核对 / Inspect',exact=True).click(timeout=60000)
   await page.get_by_role('button',name='选择 / Select',exact=True).click()
   n=await page.evaluate("()=>{const es=[...document.querySelectorAll('[data-inspector-id]')].filter(e=>!e.closest('[data-rw-inspector]')&&e.getClientRects().length);es.forEach((e,i)=>e.setAttribute('data-crawl',i));return es.length}")
   start=done.get(r,{}).get('next',0);t=time.time();fails=0
   for i in range(start,n):
    el=page.locator(f'[data-crawl="{i}"]')
    try:
     await el.evaluate("e=>e.scrollIntoView({block:'center'})")
     await el.dispatch_event('click')
     btn=page.get_by_role('button',name='新增关联已有注释',exact=True)
     await page.wait_for_function("()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('新增关联已有注释'));return b&&!b.disabled}",timeout=45000)
    except Exception as e: fails+=1
    done[r]={'next':i+1,'total':n,'fails':fails};PROG.write_text(json.dumps(done))
   done[r]['finished']=True;PROG.write_text(json.dumps(done));print(r,n,'fails',fails,round(time.time()-t),'s',flush=True)
  await b.close()
asyncio.run(main())
