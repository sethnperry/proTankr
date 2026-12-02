"use client";
// app/planner/components/dash/DashboardShell.tsx
//
// The one skeleton for a dashboard: header (with the Squawk banner above it), two rows of four chips, a hero
// column of data and a column of tools, then the footer. Wide screens put the tools and the data side by side;
// a phone is one column (chips, tools, data). A dashboard supplies only its content: chips, hero, tools.
// Each piece is passed in separately, so one failing data source never takes the page down.

import React from "react";
import type { GaugeCell } from "@/app/planner/home/DashboardChrome";
import { DashStyles, SectionLabel } from "@/app/planner/home/dashLook";
import { ToolPanel, type ToolItem } from "@/app/planner/home/DashboardChrome";
import { DashColumns } from "./DashColumns";

export type DashboardShellProps = {
  header: React.ReactNode;
  /** A message or error line under the header. */
  notice?: React.ReactNode;
  /** First row of chips (over the tools) and second row (over the hero). Up to four each. */
  chipsA: GaugeCell[];
  chipsB: GaugeCell[];
  toolsLabel?: string;
  tools: ToolItem[];
  heroLabel?: string;
  hero: React.ReactNode;
  footer?: React.ReactNode;
  /** Sheets and modals the dashboard opens. */
  children?: React.ReactNode;
};

export function DashboardShell(p: DashboardShellProps) {
  return (
    <div className="dash-wrap d2" style={{ paddingTop: 4, paddingBottom: 24 }}>
      <DashStyles />
      {p.header}
      {p.notice}
      <DashColumns a={p.chipsA} b={p.chipsB}
        left={<><SectionLabel first>{p.toolsLabel ?? "Tools"}</SectionLabel><ToolPanel items={p.tools} /></>}
        right={<><SectionLabel first>{p.heroLabel ?? "Needs you"}</SectionLabel>{p.hero}</>} />
      {p.footer}
      {p.children}
    </div>
  );
}
