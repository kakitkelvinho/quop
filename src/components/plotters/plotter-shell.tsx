"use client";

import { useState, type ReactNode } from "react";

import { SidebarFold } from "@/components/sidebar-fold";

export function PlotterShell({ sidebar, children }: { sidebar: ReactNode; children: ReactNode }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  return (
    <div
      className={`visualizerLayout${sidebarCollapsed ? " visualizerLayout--sidebarCollapsed" : ""}`}
    >
      <div className="visualizerSidebar">
        <SidebarFold
          collapsed={sidebarCollapsed}
          onToggle={() => setSidebarCollapsed((collapsed) => !collapsed)}
        />
        <section className="inputCard fieldStack" aria-label="Data">
          {sidebar}
        </section>
      </div>

      <section className="sectionCard visualizerChartCard" aria-label="Figure">{children}</section>
    </div>
  );
}
