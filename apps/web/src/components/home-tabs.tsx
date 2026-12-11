"use client";

import Link from "next/link";
import { useId, useRef, type ReactNode } from "react";

export type HomeTab = "recibir" | "enviar" | "gastar" | "cobrar";

const TABS: { id: HomeTab; label: string }[] = [
  { id: "recibir", label: "Recibir" },
  { id: "enviar", label: "Enviar" },
  { id: "gastar", label: "Gastar" },
];

export function homeTabPanelId(tab: HomeTab, baseId: string) {
  return `${baseId}-panel-${tab}`;
}

export function homeTabId(tab: HomeTab, baseId: string) {
  return `${baseId}-tab-${tab}`;
}

export function HomeTabs({
  active,
  onChange,
  id: idProp,
  collectEnabled = false,
}: {
  active: HomeTab;
  onChange: (tab: HomeTab) => void;
  id?: string;
  collectEnabled?: boolean;
}) {
  const reactId = useId().replace(/:/g, "");
  const baseId = idProp ?? `home-tabs-${reactId}`;
  const listRef = useRef<HTMLDivElement>(null);
  const tabs = TABS;

  const selectIndex = (index: number) => {
    const next = tabs[(index + tabs.length) % tabs.length];
    onChange(next.id);
    window.requestAnimationFrame(() => {
      listRef.current
        ?.querySelector<HTMLElement>(`#${homeTabId(next.id, baseId)}`)
        ?.focus();
    });
  };

  return (
    <div className={`grid ${collectEnabled ? "grid-cols-[3fr_1fr]" : "grid-cols-1"} gap-1 rounded-[8px] border border-wallet-border bg-wallet-card p-1`}>
    <div
      ref={listRef}
      role="tablist"
      aria-label="Acciones de mi cuenta"
      className="grid grid-cols-3 gap-1"
      onKeyDown={(event) => {
        if (event.key === "ArrowRight") {
          event.preventDefault();
          selectIndex(tabs.findIndex((tab) => tab.id === active) + 1);
        } else if (event.key === "ArrowLeft") {
          event.preventDefault();
          selectIndex(tabs.findIndex((tab) => tab.id === active) - 1);
        } else if (event.key === "Home") {
          event.preventDefault();
          selectIndex(0);
        } else if (event.key === "End") {
          event.preventDefault();
          selectIndex(tabs.length - 1);
        }
      }}
    >
      {tabs.map((tab) => {
        const selected = tab.id === active;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={homeTabId(tab.id, baseId)}
            aria-selected={selected}
            aria-controls={homeTabPanelId(tab.id, baseId)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.id)}
            className={
              selected
                ? "h-11 min-h-11 rounded-[6px] bg-wallet-brand text-sm font-semibold text-wallet-on-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wallet-brand"
                : "h-11 min-h-11 rounded-[6px] text-sm font-semibold text-wallet-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wallet-brand"
            }
          >
            {tab.label}
          </button>
        );
      })}
    </div>
      {collectEnabled&&<Link href="/collections/merchant" className="flex min-h-11 items-center justify-center rounded-[6px] text-sm font-semibold text-wallet-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-wallet-brand">Cobrar</Link>}
    </div>
  );
}

export function HomeTabPanel({
  tab,
  active,
  baseId,
  children,
}: {
  tab: HomeTab;
  active: HomeTab;
  baseId: string;
  children: ReactNode;
}) {
  const selected = tab === active;
  return (
    <div
      role="tabpanel"
      id={homeTabPanelId(tab, baseId)}
      aria-labelledby={homeTabId(tab, baseId)}
      hidden={!selected}
    >
      {selected ? children : null}
    </div>
  );
}
