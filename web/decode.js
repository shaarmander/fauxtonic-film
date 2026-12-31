// LibRaw in an isolated, short-lived worker. Discard the WASM heap after demosaic.
self.onmessage=async ({data:{raw,wasm}})=>{
  try {
    const binary=URL.createObjectURL(new Blob([wasm],{type:'application/wasm'}));
    const lib=await Module({locateFile:()=>binary});
    URL.revokeObjectURL(binary);
    const reader=new lib.LibRaw();
    reader.open(new Uint8Array(raw),{halfSize:false,noAutoBright:true,outputBps:16,
      gamm:[1,1],useCameraWb:true,outputColor:1,userQual:1});
    const im=reader.imageData();
    if(!im?.data || im.colors<3 || !im.width)throw Error('Unsupported RAW mosaic');
    const pixels=im.data.slice();
    self.postMessage({pixels,w:im.width,h:im.height,channels:im.colors||3,bits:im.bits},[pixels.buffer]);
  } catch(e) {self.postMessage({error:'Could not decode this RAW. Try a supported DNG, JPEG or PNG.'})}
};
