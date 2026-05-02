"use client";
// 직군 배지 — 신뢰도 낮으면 경고 아이콘 표시
import React from "react";

const COLORS: Record<string, string> = {
  스태프: "bg-slate-100 text-slate-700 border-slate-300",
  비즈니스: "bg-blue-50 text-blue-700 border-blue-300",
  개발: "bg-emerald-50 text-emerald-700 border-emerald-300",
  제품: "bg-purple-50 text-purple-700 border-purple-300",
  C레벨: "bg-amber-50 text-amber-800 border-amber-300",
};

export function RoleBadge({
  role,
  confidence,
}: {
  role?: string | null;
  confidence?: string | null;
}) {
  if (!role) return <span className="text-slate-400 text-xs">미분류</span>;
  const cls = COLORS[role] ?? "bg-slate-50 text-slate-600 border-slate-200";
  const warn = confidence === "low" || confidence === "medium";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs ${cls}`}
      title={confidence ? `신뢰도: ${confidence}` : ""}
    >
      {warn ? <span>⚠️</span> : null}
      {role}
    </span>
  );
}
