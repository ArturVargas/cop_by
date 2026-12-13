"use client";

import { useEffect } from "react";

export const pesosUrl = "https://celo.copby.money/";

export function inMiniPay() {
  const provider = (window as Window & { ethereum?: { isMiniPay?: boolean } }).ethereum;
  return provider?.isMiniPay === true || /MiniPay/i.test(navigator.userAgent);
}

export function MiniPayEntry() {
  useEffect(() => {
    const redirect = () => {
      if (inMiniPay()) window.location.replace(pesosUrl);
    };
    redirect();
    window.addEventListener("ethereum#initialized", redirect);
    window.addEventListener("pageshow", redirect);
    const retry = window.setTimeout(redirect, 750);
    return () => {
      window.clearTimeout(retry);
      window.removeEventListener("ethereum#initialized", redirect);
      window.removeEventListener("pageshow", redirect);
    };
  }, []);
  return null;
}
