// Run the real worker calibration in Node at package time. Never send it image data.
// The Rust tracer initializes the same fresh patch and histogram for each stock.
const fs=require('node:fs');
const {gzipSync}=require('node:zlib');
const rows=JSON.parse(fs.readFileSync(0,'utf8'));
const wasm=fs.readFileSync('trace/target/wasm32-unknown-unknown/release/silver_trace.wasm');
global.self=global;
require('./web/traceWorker.js');
const responses={};
global.postMessage=({response,id,error,...meta})=>{
 if(error)throw Error(error);
 if(response?.length!==2048||!response.every(Number.isFinite))throw Error('Invalid response '+id);
 // Compress along the dose axis. Each column holds 512 float32 values.
 const columns=Buffer.alloc(8192);
 for(let i=0;i<2048;i++)columns.writeFloatLE(response[i],(i%4)*2048+4*(i>>2));
 responses[id]={...meta,curve:gzipSync(columns,{level:9}).toString('base64')};
};
(async()=>{
 for(const habit of [0,1,2])await self.onmessage({data:{habit,id:'habit'+habit,wasm:habit?null:wasm}});
 for(const {id,habit,model} of rows)await self.onmessage({data:{id,habit,model}});
 process.stdout.write(JSON.stringify(responses));
})().catch(e=>{console.error(e);process.exitCode=1});
