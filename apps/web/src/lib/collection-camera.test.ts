import test from "node:test";
import assert from "node:assert/strict";
import QRCode from "qrcode";
import { decodeCollectionFrame,startCollectionCamera } from "./collection-camera";

test("camera decoder reads an actual collection QR without trusting encoded payment terms",()=>{
  const payload="copby:collection:80ff7472-4d9e-4693-a6a4-abd41bc923af";
  const code=QRCode.create(payload,{errorCorrectionLevel:"M"});
  const scale=6,margin=4,width=(code.modules.size+margin*2)*scale;
  const pixels=new Uint8ClampedArray(width*width*4).fill(255);
  for(let y=0;y<width;y++)for(let x=0;x<width;x++){
    const row=Math.floor(y/scale)-margin,column=Math.floor(x/scale)-margin;
    if(row>=0&&column>=0&&row<code.modules.size&&column<code.modules.size&&code.modules.get(row,column)){
      const offset=(y*width+x)*4;pixels[offset]=pixels[offset+1]=pixels[offset+2]=0;
    }
  }
  assert.equal(decodeCollectionFrame(pixels,width,width),payload);
  assert.equal(decodeCollectionFrame(new Uint8ClampedArray(40*40*4).fill(255),40,40),null);
});

test("closing the reader stops a camera granted after the view was closed",async()=>{
  const originals=["window","document","navigator"].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)] as const);
  let grant!:(value:MediaStream)=>void,stops=0,callbacks=0;
  const stream={getTracks:()=>[{stop:()=>stops++}]} as unknown as MediaStream;
  const video={srcObject:null} as unknown as HTMLVideoElement;
  try{
    Object.defineProperty(globalThis,"window",{configurable:true,value:{isSecureContext:true}});
    Object.defineProperty(globalThis,"document",{configurable:true,value:{addEventListener(){},removeEventListener(){}}});
    Object.defineProperty(globalThis,"navigator",{configurable:true,value:{mediaDevices:{getUserMedia:()=>new Promise<MediaStream>(resolve=>{grant=resolve;})}}});
    const close=startCollectionCamera(video,()=>callbacks++,()=>callbacks++);close();grant(stream);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(stops,1);assert.equal(callbacks,0);assert.equal(video.srcObject,null);
  }finally{for(const [key,descriptor] of originals){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key);}}
});
