"use client";

import type { ReactNode } from "react";
import { usePlayer } from "@/components/providers";
import { PlayerBar } from "@/components/player/PlayerBar";
import { MobileDock } from "./MobileDock";
import { Notice } from "./Notice";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";

export function AppShell({ children }: { children: ReactNode }) {
  const { current } = usePlayer();
  return (
    <>
      <div className="ambient" aria-hidden />
      <Sidebar />
      <div className="lg:pl-72">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8 lg:pr-8">
          <TopBar />
          <main className={`pt-4 transition-[padding] duration-500 ${current ? "pb-64 lg:pb-40" : "pb-32 lg:pb-16"}`}>{children}</main>
        </div>
      </div>
      <Notice />
      <PlayerBar />
      <MobileDock />
    </>
  );
}
