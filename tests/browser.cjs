const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const artifacts=path.join(__dirname,'artifacts');fs.mkdirSync(artifacts,{recursive:true});
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});
 const context=await browser.newContext({viewport:{width:1440,height:1100},acceptDownloads:true});
 const page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(process.env.QRIS_TEST_URL || 'http://localhost/qris/');
 await page.getByRole('button',{name:'Generate QRIS',exact:false}).click();
 assert.match(await page.locator('#toast').innerText(),/Tambahkan/);
 await page.locator('#start-add').click();
 await page.locator('#use-example').click();
 assert.equal(await page.locator('#candidate-name').innerText(),'A M David');
 await page.locator('#save-merchant').click();
 await page.locator('[data-amount="75000"]').click();
 await page.locator('#generate-button').click();
 assert.equal(await page.locator('#result-amount').innerText(),'Rp75.000');
 assert.equal(await page.locator('#result-payload').inputValue(),require('../assets/qris.js').generate(require('../assets/qris.js').EXAMPLE,75000).payload);
 await page.screenshot({path:path.join(artifacts,'qris-desktop.png'),fullPage:true});
 const downloadPromise=page.waitForEvent('download');await page.locator('#download').click();const download=await downloadPromise;
 await download.saveAs(path.join(artifacts,'qris-output.png'));
 await page.locator('#amount').fill('100');
 assert.equal(await page.locator('#result').isVisible(),false);
 await page.reload();
 assert.equal(await page.locator('#merchant-name').innerText(),'A M David');
 assert.equal(await page.locator('.history-row').count(),1);
 await page.locator('.history-row button').click();
 assert.equal(await page.locator('#result-amount').innerText(),'Rp75.000');
 // Generate the original source as a QR image, then exercise the real file upload flow.
 const fixture=await page.evaluate(()=>{
  const q=qrcode(0,'M');q.addData(Qris.EXAMPLE,'Byte');q.make();
  const c=document.createElement('canvas'),n=q.getModuleCount(),s=6;c.width=c.height=(n+8)*s;
  const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='black';
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(q.isDark(y,x))ctx.fillRect((x+4)*s,(y+4)*s,s,s);
  return c.toDataURL();
 });
 await page.locator('#add-merchant').click();
 await page.locator('#image-input').setInputFiles({name:'static.png',mimeType:'image/png',buffer:Buffer.from(fixture.split(',')[1],'base64')});
 await page.waitForFunction(()=>!document.getElementById('candidate').hidden);
 assert.equal(await page.locator('#candidate-name').innerText(),'A M David');
 await page.locator('#close-import').click();
 // Dynamic QR images cannot be saved as static source.
 await page.locator('#add-merchant').click();await page.locator('#image-input').setInputFiles(path.join(artifacts,'qris-output.png'));
 await page.waitForFunction(()=>document.getElementById('import-message').textContent.includes('statis'));
 await page.locator('#close-import').click();
 // Test camera denial and scanner lifecycle using a synthetic camera stream.
 await page.locator('#add-merchant').click();await page.locator('[data-tab="camera"]').click();
 await page.evaluate(()=>{navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('denied','NotAllowedError');};});
 await page.locator('#start-camera').click();
 await page.waitForFunction(()=>document.getElementById('import-message').textContent.includes('ditolak'));
 await page.evaluate(()=>{
  navigator.mediaDevices.getUserMedia=async()=>{
   const q=qrcode(0,'M');q.addData(Qris.EXAMPLE,'Byte');q.make();
   const n=q.getModuleCount(),s=8,c=document.createElement('canvas');c.width=c.height=(n+8)*s;
   const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='black';
   for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(q.isDark(y,x))ctx.fillRect((x+4)*s,(y+4)*s,s,s);
   window.testCamera=c.captureStream(5);window.testCameraCanvas=c;return window.testCamera;
  };
 });
 await page.locator('#start-camera').click();await page.waitForFunction(()=>!document.getElementById('candidate').hidden);
 assert.equal(await page.locator('#candidate-name').innerText(),'A M David');
 assert.equal(await page.evaluate(()=>window.testCamera.getTracks().every(t=>t.readyState==='ended')),true);
 await page.locator('#close-import').click();
 // Backup, remove and restore actual downloaded file.
 const backupPromise=page.waitForEvent('download');await page.locator('#backup').click();await (await backupPromise).saveAs(path.join(artifacts,'qris-backup.json'));
 page.once('dialog',d=>d.accept());await page.locator('#delete-merchant').click();
 assert.equal(await page.locator('#merchant-empty').isVisible(),true);
 await page.locator('#start-add').click();await page.locator('#restore-input').setInputFiles(path.join(artifacts,'qris-backup.json'));
 await page.waitForFunction(()=>!document.getElementById('merchant-panel').hidden);
 assert.equal(await page.locator('#merchant-name').innerText(),'A M David');
 await page.locator('#amount').fill('10000001');await page.locator('#generate-button').click();
 assert.equal(await page.locator('#result').isVisible(),false);
 await page.locator('[data-amount="75000"]').click();await page.locator('#generate-button').click();
 await page.setViewportSize({width:390,height:844});
 await page.screenshot({path:path.join(artifacts,'qris-mobile.png'),fullPage:true});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.emulateMedia({media:'print'});
 assert.equal(await page.locator('#payment-card').isVisible(),true);
 assert.equal(await page.locator('.composer').isVisible(),false);
 assert.deepEqual(errors,[]);
 console.log('PASS: merchant save/reload, 75000 generation, PNG export/re-import, source image upload, backup/restore, amount validation, stale QR clearing, mobile and print.');
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
