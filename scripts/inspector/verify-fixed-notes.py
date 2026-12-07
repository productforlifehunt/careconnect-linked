"""Read-only browser acceptance of listing-note changes; no WordPress writes or credentials."""
import asyncio,json,re,sys
from pathlib import Path
from playwright.async_api import async_playwright
ROOT=Path('/dev-server/docs/inspector/listing-card-fix-browser-2026-12-07');ROOT.mkdir(parents=True,exist_ok=True)
NOTES=json.loads(Path('/tmp/browser/vf/targets.json').read_text())
P={'6840':'6331','6844':'1','6854':'6375','6855':'11493','6856':'6422','6858':'6480','6859':'11490','6860':'6479','6861':'11491','6862':'11492','6863':'6168','6864':'6278','6865':'6249','6866':'11489','6867':'11487','6868':'12103','10564':'6145','10565':'6247','10589':'12107','10590':'6443'}
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  state=Path('/tmp/browser/vf/session.json')
  context=await browser.new_context(viewport={'width':1280,'height':1800},**({'storage_state':str(state)} if state.exists() else {}))
  page=await context.new_page()
  await page.goto('http://localhost:8080/dashboard' if state.exists() else 'http://localhost:8080/auth?__site=challenged',wait_until='domcontentloaded')
  if not state.exists():
   login=page.get_by_role('button',name='核对者登录 / Proofreader sign in')
   await login.click(timeout=90000)
  panel=page.get_by_test_id('read-write-inspector-panel')
  launcher=page.get_by_role('button',name='读写核对 / Inspect',exact=True)
  await panel.or_(launcher).wait_for(timeout=90000)
  if not await panel.count():await launcher.click(timeout=90000)
  await panel.wait_for(timeout=90000)
  edge=panel.locator('[style*="cursor: w-resize"]').first;box=await edge.bounding_box()
  if box:
   await page.mouse.move(box['x']+3,box['y']+30);await page.mouse.down();await page.mouse.move(20,box['y']+30,steps=12);await page.mouse.up()
  south=panel.locator('[style*="cursor: s-resize"]').first;box=await south.bounding_box()
  if box:
   await page.mouse.move(box['x']+30,box['y']+3);await page.mouse.down();await page.mouse.move(box['x']+30,1550,steps=12);await page.mouse.up()
  state.parent.mkdir(parents=True,exist_ok=True);await context.storage_state(path=str(state))
  for nid in sys.argv[1:]:
   result={'id':nid,'title':NOTES[nid]['a55']}
   try:
    total=False;pid=P[nid] if total else nid;category='a60' if total else NOTES[nid]['a67'];label={'a60':'所有页面','a61':'所有静态读写元素','a56':'所有数据类型'}.get(category,'所有动态读写元素')
    sec=page.get_by_test_id('note-catalogue-'+category)
    if not await sec.count():await page.get_by_role('button',name=label,exact=True).click()
    await sec.get_by_role('searchbox',name='搜索'+label,exact=True).fill(pid)
    article=sec.locator('article').filter(has=page.get_by_role('button',name=re.compile(re.escape(NOTES[pid]['a55'])))).first
    await article.wait_for(timeout=90000);await article.locator('button[aria-expanded]').first.click()
    body=article.get_by_role('textbox',name='笔记 #'+pid+' 正文',exact=True);await body.wait_for(timeout=20000);await body.evaluate('(el)=>{el.scrollTop=0;el.dispatchEvent(new Event("scroll"))}')
    if total:
     row=article.locator('[data-reference-row]').filter(has=page.locator('[data-reference-title][title^="#'+nid+'("]')).first
     await row.get_by_role('button',name='查看内容',exact=True).click(timeout=15000)
     popup=page.locator('[data-note-popup-id="'+nid+'"]');body=popup.get_by_role('textbox',name='引用笔记 #'+nid+' 正文',exact=True);await body.wait_for(timeout=40000)
     assert await popup.get_by_role('textbox',name='引用笔记 #'+nid+' 标题',exact=True).input_value()==NOTES[nid]['a55']
     checked=await popup.get_by_role('switch',name='引用笔记严禁 AI 编辑',exact=True).get_attribute('aria-checked');assert checked==str(str(NOTES[nid].get('a66')).lower() in ['true','1']).lower()
     result['titleAndLockEqual']=True
    value=await body.input_value();assert value.replace('\r\n','\n')==NOTES[nid]['a56'].replace('\r\n','\n'),'全文与实时笔记不一致'
    result['fullBodyEqual']=True
    root=body.locator('xpath=ancestor::div[@data-testid="note-body-view"]')
    result['renderedSpans']=await root.locator('[data-reference-mirror] span').evaluate_all('(els)=>els.map(el=>({text:el.textContent,color:getComputedStyle(el).color}))')
    await body.evaluate('(el)=>{el.scrollTop=0;el.dispatchEvent(new Event("scroll"))}');await panel.evaluate('(el)=>{el.style.height="1400px"}');await root.scroll_into_view_if_needed();await page.wait_for_timeout(400);await root.screenshot(path=str(ROOT/(nid+'-top.png')),timeout=30000,animations='disabled')
    await body.evaluate('(el)=>{el.scrollTop=el.scrollHeight;el.dispatchEvent(new Event("scroll"))}');await page.wait_for_timeout(400);await root.screenshot(path=str(ROOT/(nid+'-end.png')),timeout=30000,animations='disabled')
    result['screenshots']=[nid+'-top.png',nid+'-end.png'];result['status']='pass'
    if total:await popup.get_by_role('button',name='收起',exact=True).click()
    await article.locator('button[aria-expanded]').first.click()
   except Exception as e:
    result['status']='fail';result['error']=str(e)
    for popup in await page.locator('[data-note-popup-id]').all():
     close=popup.get_by_role('button',name='收起',exact=True)
     if await close.count():await close.click()
   (ROOT/(nid+'.json')).write_text(json.dumps(result,ensure_ascii=False,indent=2))
   print(nid,result['status'],flush=True)
  await browser.close()
asyncio.run(main())
