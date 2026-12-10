import jsQR from "jsqr";

export function decodeCollectionFrame(data:Uint8ClampedArray,width:number,height:number) {
  return jsQR(data,width,height)?.data??null;
}

/** The caller mounts this reader only after the user asks to open the camera. */
export function startCollectionCamera(video:HTMLVideoElement,onRead:(payload:string)=>void,onError:(message:string)=>void) {
  let stopped=false,stream:MediaStream|null=null,timer:ReturnType<typeof setTimeout>|undefined;
  const stop=()=>{
    stopped=true;clearTimeout(timer);document.removeEventListener("visibilitychange",hidden);
    stream?.getTracks().forEach(track=>track.stop());video.srcObject=null;
  };
  const fail=(message:string)=>{if(stopped)return;stop();onError(message);};
  const hidden=()=>{if(document.hidden)fail("La cámara se pausó al salir de la pantalla. Puedes abrirla de nuevo o pegar el código.");};
  if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){
    queueMicrotask(()=>fail("Este navegador no permite abrir la cámara aquí. Pega el código del cobro para continuar."));return stop;
  }
  document.addEventListener("visibilitychange",hidden);
  void(async()=>{
    try{
      const acquired=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:"environment"},width:{ideal:640},height:{ideal:640}}});
      if(stopped){acquired.getTracks().forEach(track=>track.stop());return;}
      stream=acquired;
      if(document.hidden){hidden();return;}
      video.srcObject=stream;await video.play();if(stopped)return;
      const canvas=document.createElement("canvas"),context=canvas.getContext("2d",{willReadFrequently:true});
      if(!context)throw Error("canvas unavailable");
      const read=()=>{
        if(stopped)return;
        try{
          if(video.readyState>=2&&video.videoWidth&&video.videoHeight){
            const scale=Math.min(1,640/Math.max(video.videoWidth,video.videoHeight));
            canvas.width=Math.max(1,Math.round(video.videoWidth*scale));canvas.height=Math.max(1,Math.round(video.videoHeight*scale));
            context.drawImage(video,0,0,canvas.width,canvas.height);
            const frame=context.getImageData(0,0,canvas.width,canvas.height);
            const payload=decodeCollectionFrame(frame.data,frame.width,frame.height);
            if(payload){stop();onRead(payload);return;}
          }
          timer=setTimeout(read,250);
        }catch{fail("No pudimos leer la cámara. Pega el código del cobro o abre la cámara de nuevo.");}
      };
      read();
    }catch(error){
      fail(error instanceof DOMException&&["NotAllowedError","SecurityError"].includes(error.name)
        ?"No tenemos permiso para usar la cámara. Puedes habilitarlo en tu navegador o pegar el código."
        :"No pudimos abrir la cámara. Comprueba que no esté en uso o pega el código del cobro.");
    }
  })();
  return stop;
}
