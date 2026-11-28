/* Merchant catalog is server-backed; selection and QR history stay in this browser. */
'use strict';
const $ = id => document.getElementById(id);
const KEY = 'qris-browser-v2';
let state = {merchants:[],active:null,history:[],revision:""}, admin=false;
let candidate = null, result = null, camera = null, scanFrame = null, cameraSession = 0, importSession = 0, noticeTimer;
const rupiah = value => 'Rp' + Number(value).toLocaleString('id-ID');
function notice(message, error=false) {
  $('toast').textContent = message; $('toast').className = error ? 'error' : ''; $('toast').hidden=false;
  clearTimeout(noticeTimer); noticeTimer=setTimeout(()=>{$('toast').hidden=true;},6500);
}
function persist(next) {
  try { localStorage.setItem(KEY, JSON.stringify({active:next.active,history:next.history})); state={...state,...next}; return true; }
  catch { notice('Penyimpanan browser gagal. Izinkan penyimpanan atau kosongkan ruang; perubahan belum disimpan.',true); return false; }
}
function currentMerchant() { return state.merchants.find(m=>m.id===state.active); }
function readState() {
  state = {merchants:[],active:null,history:[],revision:""};
  try {
    const raw=localStorage.getItem(KEY)||localStorage.getItem('qris-local-v1'); if(!raw) return;
    const data=JSON.parse(raw);
    if(!Array.isArray(data.history)) throw new Error();
    const history=data.history.slice(0,20).filter(h=>{
      try {const qr=Qris.validate(h.payload);return qr.method==='12' && Qris.amount(qr.amount)===String(h.amount) && Number.isFinite(Date.parse(h.created));} catch{return false;}
    });
    state={...state,history,active:typeof data.active==="string"?data.active:null};
    localStorage.setItem(KEY,JSON.stringify({active:state.active,history:state.history}));localStorage.removeItem('qris-local-v1');
  } catch { notice('Data riwayat browser tidak dapat dibaca.',true); }
}
function invalidate() {
  result=null; $('result').hidden=true; $('preview-empty').hidden=false; $('preview-status').textContent='Belum dibuat';
  $('result-payload').value='';
}
function renderMerchant() {
  const m=currentMerchant(); $('merchant-empty').hidden=!!m; $('merchant-panel').hidden=!m;
  $('merchant-select').replaceChildren();
  for(const row of state.merchants) {
    const info=Qris.validate(row.payload,true), option=document.createElement('option');
    option.value=row.id; option.textContent=info.name+' · '+info.nmid; $('merchant-select').append(option);
  }
  $('merchant-select').value=state.active || '';
  $('add-merchant').hidden=!admin;$('start-add').hidden=!admin;$('delete-merchant').hidden=!admin||!m;
  if(m) {
    const info=Qris.validate(m.payload,true);
    $('merchant-name').textContent=info.name; $('merchant-city').textContent=info.city; $('merchant-nmid').textContent='NMID '+info.nmid;
  }
}
async function api(data){const r=await fetch('merchants.php',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-QRIS-Request':'1'},body:JSON.stringify(data)});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Permintaan server gagal.');return d;}
async function loadMerchants(){try{const r=await fetch('merchants.php',{credentials:'same-origin',cache:'no-store'});if(!r.ok)throw new Error();const d=await r.json();state.merchants=d.merchants.map(m=>{const x=Qris.validate(m.payload,true);return{id:x.nmid,payload:x.payload};});state.revision=d.revision;admin=!!d.admin;if(!state.merchants.some(m=>m.id===state.active))state.active=state.merchants[0]?.id||null;renderMerchant();renderHistory();updateAdmin();}catch{notice('Daftar merchant server tidak dapat dimuat. Pastikan Apache dan PHP aktif.',true);}}
function updateAdmin(){ $('admin-status').textContent=admin?'Sesi admin aktif. Perubahan daftar merchant diizinkan.':'Masuk sebagai admin untuk mengubah daftar merchant bersama.';$('admin-login').hidden=admin;$('admin-logout').hidden=!admin;renderMerchant();}
async function saveServerMerchants(rows){const d=await api({action:'save',merchants:rows,revision:state.revision});state.merchants=rows;state.revision=d.revision;persist(state);invalidate();renderMerchant();renderHistory();}
function drawQR(payload, canvas) {
  const qr=qrcode(0,'M'); qr.addData(payload,'Byte'); qr.make();
  const count=qr.getModuleCount(), scale=8, quiet=4;
  canvas.width=canvas.height=(count+quiet*2)*scale;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#000000';
  for(let y=0;y<count;y++)for(let x=0;x<count;x++)if(qr.isDark(y,x))ctx.fillRect((x+quiet)*scale,(y+quiet)*scale,scale,scale);
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
  const decoded=jsQR(pixels.data,pixels.width,pixels.height);
  if(!decoded || decoded.data!==payload) throw new Error('QR hasil tidak dapat dibaca ulang. Silakan coba kembali.');
}
function showResult(info) {
  drawQR(info.payload,$('qr-canvas'));
  result=info; $('result-name').textContent=info.name; $('result-nmid').textContent='NMID '+info.nmid;
  $('result-amount').textContent=rupiah(info.amount); $('result-payload').value=info.payload;
  $('preview-empty').hidden=true; $('result').hidden=false; $('preview-status').textContent='QR siap dipindai';
}
function renderHistory() {
  const host=$('history-list');host.replaceChildren();
  $('clear-history').disabled=!state.history.length;
  if(!state.history.length){const p=document.createElement('p');p.className='history-empty';p.textContent='Belum ada QR dibuat. QR terbaru akan tersimpan di sini.';host.append(p);return;}
  for(const h of state.history) {
    const info=Qris.validate(h.payload), row=document.createElement('div');row.className='history-row';
    const symbol=document.createElement('span');symbol.className='history-symbol';symbol.textContent='▦';
    const description=document.createElement('div'), name=document.createElement('h3'), date=document.createElement('p');
    name.textContent=info.name;date.textContent=new Date(h.created).toLocaleString('id-ID',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+' · QR dibuat';
    description.append(name,date);
    const value=document.createElement('strong');value.textContent=rupiah(info.amount);
    const button=document.createElement('button');button.className='text-button';button.textContent='Tampilkan ↗';
    button.addEventListener('click',()=>{
      try {
        invalidate();
        const m=state.merchants.find(m=>m.id===info.nmid);
        if(m){persist({...state,active:m.id});renderMerchant();}
        $('amount').value=Number(info.amount).toLocaleString('id-ID');
        showResult(info);$('result').scrollIntoView({behavior:'smooth',block:'center'});
      }catch(e){notice(e.message,true);}
    });
    row.append(symbol,description,value,button);host.append(row);
  }
}
function openImport() {
  importSession++;candidate=null;$('candidate').hidden=true;$('import-message').textContent='';$('source-payload').value='';
  $('image-input').value='';setTab('image');$('import-dialog').showModal();
}
function setTab(tab) {
  importSession++;stopCamera();candidate=null;$('candidate').hidden=true;$('import-message').textContent='';
  for(const type of ['image','camera','text'])$('tab-'+type).hidden=type!==tab;
  document.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.tab===tab);b.setAttribute('aria-pressed',String(b.dataset.tab===tab));});
}
function inspectSource(payload) {
  candidate=null;$('candidate').hidden=true;$('import-message').textContent='';
  try {
    const info=Qris.validate(payload,true);candidate=info;
    $('candidate-name').textContent=info.name;$('candidate-meta').textContent=info.city+' · NMID '+info.nmid;
    $('candidate').hidden=false;return true;
  } catch(e) { $('import-message').textContent=e.message;return false; }
}
async function readImage(file) {
  const session=++importSession;candidate=null;$('candidate').hidden=true;
  if(!file)return;
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)){$('import-message').textContent='Gunakan gambar PNG, JPG, atau WEBP.';return;}
  if(file.size>15*1024*1024){$('import-message').textContent='Gambar terlalu besar. Maksimal 15 MB.';return;}
  $('import-message').textContent='Membaca gambar…';
  let bitmap;
  try {
    bitmap=await createImageBitmap(file);
    if(session!==importSession)return;
    const canvas=document.createElement('canvas');
    let code=null;
    for(const maxSide of [1600,2400,900]){
      const scale=Math.min(1,maxSide/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);code=jsQR(pixels.data,pixels.width,pixels.height,{inversionAttempts:'attemptBoth'});
      if(code)break;
    }
    if(!code)throw new Error('QR tidak terbaca. Gunakan gambar lebih jelas atau potong gambar mendekati QR tanpa memotong tepi putihnya.');
    inspectSource(code.data);
  }catch(e){if(session===importSession)$('import-message').textContent=e.message || 'Gambar tidak dapat dibuka.';}
  finally{bitmap?.close();}
}
function stopCamera(){
  cameraSession++;if(scanFrame)cancelAnimationFrame(scanFrame);scanFrame=null;
  if(camera)camera.getTracks().forEach(track=>track.stop());camera=null;
  $('camera-video').srcObject=null;$('start-camera').disabled=false;
}
async function startCamera(){
  stopCamera();candidate=null;$('candidate').hidden=true;
  if(!window.isSecureContext || !navigator.mediaDevices?.getUserMedia){$('import-message').textContent='Kamera memerlukan HTTPS atau localhost. Untuk akses HTTP melalui IP LAN, gunakan unggah gambar.';return;}
  const session=cameraSession;$('start-camera').disabled=true;$('import-message').textContent='Izinkan kamera, lalu arahkan ke QRIS statis.';
  try{
    const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280}},audio:false});
    if(session!==cameraSession){stream.getTracks().forEach(t=>t.stop());return;}
    camera=stream;const video=$('camera-video');video.srcObject=stream;await video.play();
    if(session!==cameraSession)return;
    const canvas=document.createElement('canvas');let last=0;
    function scan(time){
      if(session!==cameraSession)return;
      if(time-last>250 && video.readyState>=2){
        last=time;const ratio=Math.min(1,960/video.videoWidth);canvas.width=Math.round(video.videoWidth*ratio);canvas.height=Math.round(video.videoHeight*ratio);
        const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(video,0,0,canvas.width,canvas.height);
        const p=ctx.getImageData(0,0,canvas.width,canvas.height),found=jsQR(p.data,p.width,p.height);
        if(found){stopCamera();inspectSource(found.data);return;}
      }
      scanFrame=requestAnimationFrame(scan);
    }
    scanFrame=requestAnimationFrame(scan);
  }catch(e){
    if(session!==cameraSession)return;stopCamera();
    $('import-message').textContent=e.name==='NotAllowedError'?'Izin kamera ditolak. Izinkan kamera di browser atau unggah gambar.':'Kamera tidak tersedia atau sedang digunakan aplikasi lain.';
  }
}
function downloadBlob(blob,filename){
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function downloadQR(){
  if(!result)return;
  const info={...result}, qr=document.createElement('canvas'), logo=$('receipt-logo'), gpn=$('gpn-logo');
  qr.width=$('qr-canvas').width;qr.height=$('qr-canvas').height;qr.getContext('2d').drawImage($('qr-canvas'),0,0);
  try{await Promise.all([logo.decode(),gpn.decode()]);}catch{notice('Logo pembayaran tidak dapat dimuat. Muat ulang halaman lalu coba lagi.',true);return;}
  const canvas=document.createElement('canvas');canvas.width=800;canvas.height=1140;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,800,1140);ctx.textAlign='center';
  ctx.drawImage(logo,60,28,320,320*logo.naturalHeight/logo.naturalWidth);
  ctx.drawImage(gpn,676,25,64,64*gpn.naturalHeight/gpn.naturalWidth);
  ctx.fillStyle='#163d33';ctx.font='bold 34px Segoe UI, sans-serif';ctx.fillText(info.name,400,138,720);
  ctx.fillStyle='#65796c';ctx.font='20px Segoe UI, sans-serif';ctx.fillText('NMID '+info.nmid,400,178);
  // Integer-scale QR keeps quiet zone and module edges sharp in the exported image.
  const modules=qr.width/8,scale=Math.floor(680/modules),size=modules*scale;
  ctx.imageSmoothingEnabled=false;ctx.drawImage(qr,(800-size)/2,195+(680-size)/2,size,size);
  ctx.fillStyle='#65796c';ctx.font='17px Segoe UI, sans-serif';ctx.fillText('TOTAL PEMBAYARAN',400,930);
  ctx.fillStyle='#163d33';ctx.font='bold 48px Segoe UI, sans-serif';ctx.fillText(rupiah(info.amount),400,990);
  ctx.fillStyle='#65796c';ctx.font='18px Segoe UI, sans-serif';ctx.fillText('Periksa nama merchant dan nominal sebelum membayar.',400,1080);
  const filename='QRIS-'+info.name.replace(/[^a-z0-9]+/gi,'-')+'-'+info.amount+'.png';
  canvas.toBlob(blob=>{if(blob)downloadBlob(blob,filename);else notice('Gambar tidak dapat diunduh.',true);},'image/png');
}
$('today').textContent=new Date().toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric'});
readState();renderMerchant();renderHistory();loadMerchants();
$('add-merchant').onclick=()=>{if(admin)openImport();else notice('Masuk sebagai admin untuk mengubah merchant.',true);};$('start-add').onclick=()=>{if(admin)openImport();else $('admin-dialog').showModal();};$('admin-button').onclick=()=>$('admin-dialog').showModal();$('close-admin').onclick=()=>$('admin-dialog').close();
$('admin-login').onsubmit=async e=>{e.preventDefault();try{await api({action:'login',password:$('admin-password').value});admin=true;$('admin-password').value='';$('admin-message').textContent='';updateAdmin();}catch(err){$('admin-message').textContent=err.message;}};
$('admin-logout').onclick=async()=>{try{await api({action:'logout'});}finally{admin=false;updateAdmin();}};
$('close-import').onclick=()=>$('import-dialog').close();
$('import-dialog').addEventListener('close',()=>{importSession++;stopCamera();});
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>setTab(b.dataset.tab));
$('help-button').onclick=()=>$('help-dialog').showModal();$('close-help').onclick=()=>$('help-dialog').close();
$('source-payload').addEventListener('input',()=>{candidate=null;$('candidate').hidden=true;});
$('validate-text').onclick=()=>inspectSource($('source-payload').value);
$('use-example').onclick=()=>{setTab('text');$('source-payload').value=Qris.EXAMPLE;inspectSource(Qris.EXAMPLE);};
$('image-input').onchange=e=>readImage(e.target.files[0]);
const drop=$('drop-zone');
drop.ondragover=e=>{e.preventDefault();drop.classList.add('dragover');};
drop.ondragleave=()=>drop.classList.remove('dragover');
drop.ondrop=e=>{e.preventDefault();drop.classList.remove('dragover');readImage(e.dataTransfer.files[0]);};
$('start-camera').onclick=startCamera;$('stop-camera').onclick=stopCamera;
window.addEventListener('pagehide',stopCamera);
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopCamera();});
$('save-merchant').onclick=()=>{
  if(!candidate)return;if(!admin){notice('Masuk sebagai admin sebelum mengubah daftar merchant.',true);return;}
  const old=state.merchants.find(m=>m.id===candidate.nmid);if(old&&old.payload!==candidate.payload&&!confirm('NMID sudah tersimpan. Ganti sumber QRIS?'))return;
  const merchants=state.merchants.filter(m=>m.id!==candidate.nmid);if(merchants.length>=100){notice('Maksimal 100 merchant tersimpan.',true);return;}merchants.push({id:candidate.nmid,payload:candidate.payload});
  saveServerMerchants(merchants).then(()=>{persist({...state,active:candidate.nmid});renderMerchant();$('import-dialog').close();notice('QRIS merchant berhasil disimpan di server.');$('amount').focus();}).catch(err=>notice(err.message,true));
};
$('merchant-select').onchange=e=>{if(persist({...state,active:e.target.value})){invalidate();renderMerchant();}else renderMerchant();};
$('delete-merchant').onclick=()=>{
  const m=currentMerchant();if(!admin||!m || !confirm('Hapus QRIS merchant ini dari server?'))return;
  const merchants=state.merchants.filter(r=>r.id!==m.id);
  saveServerMerchants(merchants).then(()=>persist({...state,active:merchants[0]?.id||null})).catch(e=>notice(e.message,true));
};
function enteredAmount(){
  const raw=$('amount').value.trim();
  if(!/^\d+$/.test(raw) && !/^\d{1,3}(\.\d{3})+$/.test(raw))throw new Error('Masukkan rupiah bulat, misalnya 75000 atau 75.000.');
  return Qris.amount(raw.replaceAll('.',''));
}
$('amount').addEventListener('input',()=>{invalidate();document.querySelectorAll('[data-amount]').forEach(b=>b.classList.remove('active'));});
$('amount').addEventListener('blur',()=>{try{$('amount').value=Number(enteredAmount()).toLocaleString('id-ID');}catch{}});
document.querySelectorAll('[data-amount]').forEach(b=>b.onclick=()=>{invalidate();$('amount').value=Number(b.dataset.amount).toLocaleString('id-ID');document.querySelectorAll('[data-amount]').forEach(x=>x.classList.toggle('active',x===b));});
$('generate-form').onsubmit=e=>{
  e.preventDefault();invalidate();
  try {
    const m=currentMerchant();if(!m)throw new Error('Tambahkan dan simpan QRIS merchant terlebih dahulu.');
    const info=Qris.generate(m.payload,enteredAmount());showResult(info);
    const history=[{payload:info.payload,amount:info.amount,created:new Date().toISOString()},...state.history].slice(0,20);
    if(persist({...state,history})){renderHistory();notice('QRIS '+rupiah(info.amount)+' berhasil dibuat.');}
    if(matchMedia('(max-width:680px)').matches)$('result').scrollIntoView({behavior:'smooth',block:'start'});
  }catch(e){invalidate();notice(e.message,true);}
};
$('download').onclick=downloadQR;$('print').onclick=()=>{if(result)window.print();};
$('copy-payload').onclick=async()=>{
  if(!result)return;
  try{await navigator.clipboard.writeText(result.payload);notice('Kode QRIS disalin.');}
  catch{$('result-payload').focus();$('result-payload').select();notice('Tekan Ctrl+C atau pilih Salin untuk menyalin kode.');}
};
$('clear-history').onclick=()=>{if(confirm('Bersihkan riwayat QR yang dibuat di browser ini?') && persist({...state,history:[]}))renderHistory();};
window.addEventListener('storage',event=>{if(event.key===KEY){invalidate();readState();renderMerchant();renderHistory();loadMerchants();}});
