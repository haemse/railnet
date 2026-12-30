const ORIGIN='https://huggingface.co';
const API=ORIGIN+'/api/datasets/yuiseki/opencellid/tree/main/parquet';
const LIMIT=24*1024*1024;
async function bounded(response,max){if(!response.ok)throw Error('Datendienst: HTTP '+response.status);const reader=response.body.getReader(),chunks=[];let size=0;try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max)throw Error('Datenbudget überschritten');chunks.push(Buffer.from(value));}return Buffer.concat(chunks);}finally{await reader.cancel().catch(()=>{});}}
async function json(url){return JSON.parse((await bounded(await fetch(url,{signal:AbortSignal.timeout(20000)}),128*1024)).toString());}
async function downloadCountry(mcc,previousSnapshot=null){
 const budget=mcc===262?96*1024*1024:LIMIT;
 const dirs=await json(API),dates=dirs.map(d=>d.path?.match(/^parquet\/(\d{4}-\d{2}-\d{2})$/)?.[1]).filter(Boolean).sort();const snapshot=dates.at(-1);if(!snapshot)throw Error('Kein Datensatz verfügbar');if(snapshot===previousSnapshot)return {unchanged:true,snapshot,checkedAt:Date.now()};
 const files=await json(API+'/'+snapshot),file=files.find(f=>f.path===`parquet/${snapshot}/cell_towers.parquet`);if(!file||!Number.isSafeInteger(file.size)||file.size<8)throw Error('Ungültiger Datensatz');
 const url=ORIGIN+'/datasets/yuiseki/opencellid/resolve/main/'+file.path;let bytes=0,reserved=0;let chain=Promise.resolve();
 // Serialize ranges and reject full-file replies before reading their body.
 const source={byteLength:file.size,slice(start,end=file.size){const task=chain.then(async()=>{if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end>file.size||end<=start)throw Error('Ungültiger Datenbereich');reserved+=end-start;if(reserved>budget)throw Error('Update würde mehr als das Downloadlimit laden');const r=await fetch(url,{headers:{Range:`bytes=${start}-${end-1}`},signal:AbortSignal.timeout(30000)});if(r.status!==206||r.headers.get('content-range')!==`bytes ${start}-${end-1}/${file.size}`){await r.body?.cancel();throw Error('Datendienst unterstützt keine sparsame Teilabfrage');}const b=await bounded(r,end-start);if(b.length!==end-start)throw Error('Unvollständige Daten');bytes+=b.length;return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);});chain=task.catch(()=>{});return task;}};
 const {parquetReadObjects,parquetMetadataAsync}=await import('hyparquet'),{compressors}=await import('hyparquet-compressors');
 const metadata=await parquetMetadataAsync(source);let offset=0,rowStart=Infinity,rowEnd=0;for(const group of metadata.row_groups){const stats=group.columns.find(c=>c.meta_data.path_in_schema[0]==='mcc')?.meta_data.statistics;if(stats&&Number(stats.min_value??stats.min)<=mcc&&Number(stats.max_value??stats.max)>=mcc){rowStart=Math.min(rowStart,offset);rowEnd=offset+Number(group.num_rows);}offset+=Number(group.num_rows);}if(!Number.isFinite(rowStart))throw Error('Keine regionalen Datengruppen');
 const cells=await parquetReadObjects({file:source,metadata,rowStart,rowEnd,columns:['radio','mcc','net','area','cell','lon','lat','updated'],compressors});
 const {cellKey}=require('./towers');const rows=[];
 for(const c of cells){if(Number(c.mcc)!==mcc)continue;const key=cellKey({rat:c.radio,mcc:c.mcc,mnc:c.net,area:c.area,cellId:c.cell}),lat=Number(c.lat),lon=Number(c.lon);if(!key||!Number.isFinite(lat)||!Number.isFinite(lon)||lat<45||lat>56||lon<5||lon>18)continue;rows.push({id:key,key,lat,lon,label:`${c.radio} · ${mcc}/${c.net} · Zelle ${c.cell}`,source:'OpenCellID · CC BY-SA 4.0',estimated:true,updated:Number(c.updated)||null});}
 if(!rows.length||rows.length>2000000)throw Error('Unplausible Zahl regionaler Funkzellen');return {snapshot,checkedAt:Date.now(),downloadedAt:Date.now(),bytes,rows,provenance:'OpenCellID via yuiseki/opencellid · regional gefiltert, Format umgewandelt · CC BY-SA 4.0'};
}
module.exports={downloadAustria:s=>downloadCountry(232,s),downloadGermany:s=>downloadCountry(262,s),bounded};
