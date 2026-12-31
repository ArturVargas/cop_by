"use client";

import { createContext, useContext } from "react";
import type { ClientView } from "@/lib/white-label/access";

export const ClientContext = createContext<ClientView | null>(null);
export const useWalletClient = () => useContext(ClientContext);
