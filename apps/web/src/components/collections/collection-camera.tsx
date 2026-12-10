"use client";
import { useEffect,useRef } from "react";
import { Button } from "@/components/ui/button";
import { startCollectionCamera } from "@/lib/collection-camera";

export function CollectionCamera({onRead,onError,onClose}:{onRead:(payload:string)=>void;onError:(message:string)=>void;onClose:()=>void}) {
  const video=useRef<HTMLVideoElement>(null);
  const callbacks=useRef({onRead,onError});callbacks.current={onRead,onError};
  useEffect(()=>{
    if(!video.current)return;
    return startCollectionCamera(video.current,payload=>callbacks.current.onRead(payload),message=>callbacks.current.onError(message));
  },[]);
  return <div className="mt-4 space-y-3">
    <p className="text-sm leading-6 text-wallet-muted" role="status">Apunta al QR del comercio. La imagen se procesa en tu dispositivo.</p>
    <video ref={video} autoPlay muted playsInline aria-label="Cámara para leer el QR del cobro" className="aspect-square w-full rounded-[8px] bg-wallet-ink object-cover"/>
    <Button type="button" variant="outline" className="min-h-12 w-full" onClick={onClose}>Cerrar cámara</Button>
  </div>;
}
