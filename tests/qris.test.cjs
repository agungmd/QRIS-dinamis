const test=require('node:test'),assert=require('node:assert/strict');
const Q=require('../assets/qris.js'),qr=require('../assets/vendor/qrcode.js'),decode=require('../assets/vendor/jsQR.js');
function change(id,value){return Q.checksum(Q.parse(Q.EXAMPLE).map(f=>f.id===id?{id,value}:f));}
test('CRC reference vector and original Mandiri fixture',()=>{assert.equal(Q.crc16('123456789'),'29B1');const x=Q.validate(Q.EXAMPLE,true);assert.equal(x.name,'A M David');assert.equal(x.nmid,'ID1025373503107');});
test('75000 preserves every field except initiation, amount and CRC',()=>{
 const x=Q.generate(Q.EXAMPLE,75000);
 assert.equal(x.amount,'75000');assert.equal(x.method,'12');assert.ok(x.payload.endsWith('63047646'));
 const unchanged=fs=>fs.filter(f=>!['01','54','63'].includes(f.id));
 assert.deepEqual(unchanged(x.fields),unchanged(Q.parse(Q.EXAMPLE)));
 assert.equal(x.fields.filter(f=>f.id==='54').length,1);
});
test('user supplied alternative amount order is valid too',()=>{
 const s='00020101021226690021ID.CO.BANKMANDIRI.WWW01189360000801730506600211717305066050303UMI51440014ID.CO.QRIS.WWW0215ID10253735031070303UMI5204729853033605802ID5909A M David6015Banyuwangi (Kab61056847162070703A015405750006304D985';
 assert.equal(Q.validate(s).amount,'75000');assert.throws(()=>Q.validate(s,true),/statis/);
});
test('reject tampering, truncation, duplicate fields, unsupported currency and fees',()=>{
 assert.throws(()=>Q.validate(Q.EXAMPLE.replace('A M David','B M David')),/Checksum/);
 assert.throws(()=>Q.validate(Q.EXAMPLE.slice(0,-1)));
 assert.throws(()=>Q.validate(Q.checksum([...Q.parse(Q.EXAMPLE),{id:'59',value:'OTHER'}])),/lebih dari sekali/);
 assert.throws(()=>Q.validate(change('53','840')),/Rupiah/);
 assert.throws(()=>Q.validate(change('58','US')),/Indonesia/);
 assert.throws(()=>Q.validate(Q.checksum([...Q.parse(Q.EXAMPLE),{id:'55',value:'01'}])),/tip/);
 assert.throws(()=>Q.validate(change('51','0014ID.CO.QRIS.WWW')),/NMID/);
});
test('strict amount boundaries and repeated generation do not accumulate amounts',()=>{
 for(const a of [1,999,'0','-1','1.5','75.000','1e3','',10000001,'Infinity','1,000'])assert.throws(()=>Q.generate(Q.EXAMPLE,a));
 for(const a of [1000,75000,10000000])assert.equal(Q.generate(Q.EXAMPLE,a).amount,String(a));
 assert.equal(Q.generate(Q.EXAMPLE,'01000').amount,'1000');
 assert.throws(()=>Q.generate(Q.generate(Q.EXAMPLE,1000).payload,2000),/statis/);
});
test('independent image decoder reads generated QR back at min, typical and max amounts',()=>{
 for(const amount of [1000,75000,10000000]){
  const payload=Q.generate(Q.EXAMPLE,amount).payload,code=qr(0,'M');code.addData(payload,'Byte');code.make();
  const count=code.getModuleCount(),scale=5,width=(count+8)*scale,bytes=new Uint8ClampedArray(width*width*4).fill(255);
  for(let y=0;y<count;y++)for(let x=0;x<count;x++)if(code.isDark(y,x))
   for(let dy=0;dy<scale;dy++)for(let dx=0;dx<scale;dx++){const p=(((y+4)*scale+dy)*width+(x+4)*scale+dx)*4;bytes[p]=bytes[p+1]=bytes[p+2]=0;}
  assert.equal(decode(bytes,width,width).data,payload);
 }
});
