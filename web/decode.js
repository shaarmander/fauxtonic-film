// One raw file per worker. Terminating after the transfer frees the decoder heap.
self.onmessage=async ({data:{raw,wasm,limits}})=>{
  let binary,reader;
  try{
    binary=URL.createObjectURL(new Blob([wasm],{type:'application/wasm'}));
    const lib=await Module({locateFile:()=>binary});
    reader=new lib.LibRaw();
    const bytes=new Uint8Array(raw);
    // The binding ignores gamma arrays without all six entries. Keep linear RGB until display.
    const options={halfSize:false,noAutoBright:true,outputBps:16,
      gamm:[1,1,0,0,0,0],useCameraWb:true,outputColor:1,userQual:1};
    reader.open(bytes,options);
    // Inspect dimensions before unpacking. Decode large mosaics at half the
    // linear dimensions when a full decode would exceed twice the scan budget.
    const {width,height}=reader.metadata(false);
    if(!width||!height)throw Error('Invalid RAW dimensions');
    if(width*height>2*limits.pixels || Math.max(width,height)>2*limits.edge){
      reader.open(bytes,{...options,halfSize:true});
    }
    const im=reader.imageData();
    if(!im?.data || im.colors<3 || !im.width || !im.height ||
       !(im.data instanceof Uint16Array) || im.bits!==16 ||
       im.data.length!==im.width*im.height*im.colors)throw Error('Unsupported RAW mosaic');
    // The wrapper already copies to a JS-owned buffer. Avoid a second RGB copy.
    const pixels=im.data;
    const reduced=im.width<width*.8 && im.height<height*.8;
    self.postMessage({pixels,w:im.width,h:im.height,channels:im.colors,bits:im.bits,reduced},[pixels.buffer]);
  }catch(e){
    self.postMessage({error:'This RAW file could not be decoded. Try an uncompressed DNG or export a JPEG or PNG from your camera app.'});
  }finally{
    reader?.delete();
    if(binary)URL.revokeObjectURL(binary);
  }
};
