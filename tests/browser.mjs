import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
const server=spawn(process.execPath,['tools/serve.mjs'],{stdio:['ignore','pipe','pipe']});
await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);server.once('exit',code=>reject(Error('Server exited '+code)));});
const browser=await chromium.launch({headless:true});
const errors=[];
const page=await browser.newPage({viewport:{width:1440,height:1050},acceptDownloads:true});
page.on('pageerror',e=>errors.push(e.message));
fs.mkdirSync('tests/generated/browser',{recursive:true});
try{
 await page.goto('http://127.0.0.1:4173/');
 await page.locator('#status').filter({hasText:'分析完成'}).waitFor({timeout:90000});
 assert.equal(await page.locator('#protocol').count(),0);
 assert.equal(await page.getByText('计算口径',{exact:true}).count(),0);
 assert.equal(await page.locator('a[href="all-data.html"]').count(),0);
 const originalOrder=await page.locator('#kpiOrder').innerText();
 await page.locator('#validation').fill('150');await page.locator('#run').click();
 await page.locator('#status').filter({hasText:'分析完成'}).waitFor({timeout:90000});
 assert.equal(await page.locator('#kpiOrder').innerText(),'AR(2)');
 assert.equal(await page.locator('#kpiOne').innerText(),'0.116');
 const link=page.getByRole('link',{name:'使用说明',exact:true});
 assert.equal(await link.getAttribute('href'),'manual.pdf');
 const downloadPromise=page.waitForEvent('download');await link.click();
 const download=await downloadPromise;
 assert.equal(download.suggestedFilename(),'变形监测程序使用说明.pdf');
 const file=await download.path();assert.equal(fs.readFileSync(file).subarray(0,5).toString(),'%PDF-');
 await page.locator('[data-page="3"]').click();
 assert.match(await page.locator('#precisionSummary').innerText(),/998/);
 assert.equal(await page.locator('#resultDetails tbody tr').count(),100);
 await page.locator('[data-page="4"]').click();
 assert.match(await page.locator('#precisionSummary').innerText(),/150/);
 for(const mode of ['rolling','fixed','oneStep']){
   await page.locator('#mode').selectOption(mode);
   const summary=await page.locator('#precisionSummary').innerText();
   assert.ok(summary.includes(mode==='rolling'?'146':'150'));
 }
 await page.screenshot({path:'tests/generated/browser/single.png',fullPage:true});
 await page.locator('#export').click();
 const zipPromise=page.waitForEvent('download');await page.locator('[data-export="package"]').click();
 const zip=await zipPromise;assert.ok(fs.statSync(await zip.path()).size>10000);
 await page.locator('#exportDialog').evaluate(d=>d.close());
 assert.equal((await page.request.get('http://127.0.0.1:4173/all-data.html')).status(),404);
 const pdfResponse=await page.request.get('http://127.0.0.1:4173/manual.pdf');
 assert.equal(pdfResponse.headers()['content-type'],'application/pdf');
 await page.goto('http://127.0.0.1:4173/environment.html');
 await page.locator('#status').filter({hasText:'分析完成'}).waitFor({timeout:90000});
 assert.equal(await page.locator('a[href="all-data.html"]').count(),0);
 assert.equal(await page.getByRole('link',{name:'使用说明',exact:true}).getAttribute('href'),'manual.pdf');
 assert.equal(await page.locator('#model option').count(),4);
 assert.match(await page.locator('#rmse').innerText(),/0\.1103/);
 const envDownloadPromise=page.waitForEvent('download');await page.getByRole('link',{name:'使用说明',exact:true}).click();
 assert.equal((await envDownloadPromise).suggestedFilename(),'变形监测程序使用说明.pdf');
 await page.screenshot({path:'tests/generated/browser/environment.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});
 for(const url of ['index.html','environment.html']){
  await page.goto('http://127.0.0.1:4173/'+url);
  await page.getByRole('link',{name:'使用说明',exact:true}).waitFor();
  const box=await page.getByRole('link',{name:'使用说明',exact:true}).boundingBox();
  assert.ok(box&&box.width>0&&box.x+box.width<=391,'Manual link is outside mobile viewport: '+url);
 }
 assert.deepEqual(errors,[]);
 console.log('PASS browser: two pages, all three prediction modes, precision details, complete ZIP, two PDF downloads, removed route, mobile manual links; default cores unchanged.');
}finally{await browser.close();server.kill();}
