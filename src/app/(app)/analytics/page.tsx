"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Download } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { activeUsersSeries, messageSeries } from "@/lib/data";
import { Stagger, StaggerItem } from "@/components/motion/Stagger";

const CHART_ANIM = { isAnimationActive: true, animationDuration: 800, animationEasing: "ease-out" } as const;

const deliveries = [
  { day: "Mon", done: 42, late: 5 },
  { day: "Tue", done: 51, late: 3 },
  { day: "Wed", done: 47, late: 8 },
  { day: "Thu", done: 63, late: 4 },
  { day: "Fri", done: 70, late: 6 },
  { day: "Sat", done: 58, late: 2 },
  { day: "Sun", done: 39, late: 1 },
];

function exportCsv() {
  const rows = ["day,messages,active_users", ...messageSeries.map((m, i) => `${m.day},${m.value},${activeUsersSeries[i].value}`)];
  const url = URL.createObjectURL(new Blob([rows.join("\n")], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "analytics.csv";
  a.click();
  URL.revokeObjectURL(url);
}

const grid = <CartesianGrid vertical={false} stroke="rgba(120,120,160,0.15)" />;

export default function AnalyticsPage() {
  return (
    <>
      <PageHeader
        title="Analytics"
        subtitle="Ringkasan aktivitas 7 hari terakhir"
        actions={
          <button className="btn-ghost" onClick={exportCsv}>
            <Download size={16} /> Export CSV
          </button>
        }
      />
      <Stagger className="grid gap-5 lg:grid-cols-2" stagger={0.12}>
        <StaggerItem className="card p-5">
          <h2 className="mb-3 font-bold">Messages per day</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={messageSeries}>
                {grid}
                <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={12} />
                <YAxis tickLine={false} axisLine={false} fontSize={12} />
                <Tooltip />
                <Area dataKey="value" stroke="#4f46e5" fill="#6366f133" strokeWidth={2.5} {...CHART_ANIM} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </StaggerItem>
        <StaggerItem className="card p-5">
          <h2 className="mb-3 font-bold">Active users</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={activeUsersSeries}>
                {grid}
                <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={12} />
                <YAxis tickLine={false} axisLine={false} fontSize={12} />
                <Tooltip />
                <Line dataKey="value" stroke="#10b981" strokeWidth={2.5} dot={false} {...CHART_ANIM} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </StaggerItem>
        <StaggerItem className="card p-5 lg:col-span-2">
          <h2 className="mb-3 font-bold">Delivery tracking</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={deliveries}>
                {grid}
                <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={12} />
                <YAxis tickLine={false} axisLine={false} fontSize={12} />
                <Tooltip />
                <Bar dataKey="done" name="Selesai" stackId="a" fill="#4f46e5" {...CHART_ANIM} />
                <Bar dataKey="late" name="Terlambat" stackId="a" fill="#f59e0b" radius={[6, 6, 0, 0]} {...CHART_ANIM} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </StaggerItem>
      </Stagger>
    </>
  );
}
