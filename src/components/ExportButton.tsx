"use client";
// 선택/전체 JSON 추출 버튼
import React from "react";

export function ExportButton({
  label,
  ids,
}: {
  label: string;
  ids?: number[];
}) {
  const onClick = async () => {
    const res = await fetch("/api/export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(ids && ids.length > 0 ? { ids } : { all: true }),
    });
    if (!res.ok) {
      alert("추출 실패");
      return;
    }
    const blob = await res.blob();
    const cd = res.headers.get("Content-Disposition") ?? "";
    const m = cd.match(/filename="([^"]+)"/);
    const filename = m ? m[1] : "LinkedinUsers.json";
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <button
      className="rounded border border-slate-300 bg-white px-3 py-1 text-sm hover:bg-slate-50"
      onClick={onClick}
    >
      {label}
    </button>
  );
}
