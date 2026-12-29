const vendor=name=>new URL('./'+name,import.meta.url).href;
export async function recognizeReceipt(blob,progress=()=>{}){
 if(!(blob instanceof Blob)||!blob.size||blob.size>12*1024*1024)throw Error('请输入 12 MiB 以内的图片');
 const bytes=new Uint8Array(await blob.slice(0,16).arrayBuffer());
 const jpeg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 const png=bytes.length>=8&&[137,80,78,71,13,10,26,10].every((n,i)=>n===bytes[i]);
 const webp=bytes.length>=12&&String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP';
 if(!jpeg&&!png&&!webp)throw Error('仅支持 JPG、PNG、WebP 图片');
 const bmp=await createImageBitmap(blob);let canvas;
 try{if(bmp.width*bmp.height>25000000)throw Error('图片像素过大，请裁剪后重试');
  const scale=Math.min(1,2000/Math.max(bmp.width,bmp.height));
  canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bmp.width*scale));canvas.height=Math.max(1,Math.round(bmp.height*scale));
  const ctx=canvas.getContext('2d',{alpha:false});ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bmp,0,0,canvas.width,canvas.height);
 }finally{bmp.close();}
 const {default:Tesseract}=await import('./tesseract.esm.min.js');
 let worker,expired=false,timer;
 const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('识别超时，请裁剪清晰区域或手动粘贴原文。')),90000);});
 const task=(async()=>{worker=await Tesseract.createWorker(['eng','chi_sim'],1,{workerPath:vendor('worker.min.js'),corePath:vendor('tesseract-core-lstm.wasm.js'),langPath:vendor('.').slice(0,-1),workerBlobURL:false,cacheMethod:'none',logger:m=>{if(!expired){const pct=Number.isFinite(m.progress)?' '+Math.round(m.progress*100)+'%':'';progress(m.status==='recognizing text'?'识别文字'+pct:'准备本地识别'+pct);}}});
 if(expired){await worker.terminate();throw Error('识别已停止');}
 const r=await worker.recognize(canvas);return {text:String(r?.data?.text||'').trim().slice(0,18000),confidence:r?.data?.confidence??null};})();
 try{return await Promise.race([task,timeout]);}finally{expired=true;clearTimeout(timer);if(worker)await worker.terminate().catch(()=>{});}
}
