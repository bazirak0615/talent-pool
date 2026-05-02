"use client";
// 메인 리스트뷰 — TanStack Table + react-virtual 가상 스크롤
import React, { useMemo, useRef } from "react";
import {
  ColumnDef,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  SortingState,
  useReactTable,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { RoleBadge } from "./RoleBadge";

export type PersonRow = {
  id: number;
  owner: string;
  linkedinUrl: string;
  fullName: string | null;
  position: string | null;
  rawPosition: string | null;
  company: string | null;
  rawCompany: string | null;
  roleGroup: string | null;
  roleSubGroup: string | null;
  roleGroupConfidence: string | null;
  yearsMin: number | null;
  yearsMax: number | null;
  phone: string | null;
  email: string | null;
  hasChat: boolean;
  keywords: string | null;
  notes: string | null;
};

function Highlight({ text, query }: { text: string; query?: string }) {
  if (!query || !text) return <>{text}</>;
  const q = query.toLowerCase();
  const idx = text.toLowerCase().indexOf(q);
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-yellow-200 rounded px-0.5">{text.slice(idx, idx + query.length)}</mark>
      {text.slice(idx + query.length)}
    </>
  );
}

export function ListView({
  people,
  selected,
  onToggleSelect,
  onSelectAll,
  onOpen,
  highlight,
}: {
  people: PersonRow[];
  selected: Set<number>;
  onToggleSelect: (id: number) => void;
  onSelectAll: (ids: number[], selectAll: boolean) => void;
  onOpen: (id: number) => void;
  highlight?: string;
}) {
  const columns = useMemo<ColumnDef<PersonRow>[]>(
    () => [
      {
        id: "select",
        enableSorting: false,
        header: () => {
          const allIds = people.map((p) => p.id);
          const allSelected = allIds.length > 0 && allIds.every((id) => selected.has(id));
          const someSelected = !allSelected && allIds.some((id) => selected.has(id));
          return (
            <input
              type="checkbox"
              checked={allSelected}
              ref={(el) => { if (el) el.indeterminate = someSelected; }}
              onChange={() => onSelectAll(allIds, !allSelected)}
            />
          );
        },
        size: 36,
        cell: ({ row }) => (
          <input
            type="checkbox"
            checked={selected.has(row.original.id)}
            onClick={(e) => e.stopPropagation()}
            onChange={() => onToggleSelect(row.original.id)}
          />
        ),
      },
      {
        header: "계정",
        accessorKey: "owner",
        size: 90,
        cell: ({ row }) => {
          const o = row.original.owner;
          if (o === "둘다") return <span className="text-xs">홍길동, 홍길동2</span>;
          return <span className="text-xs">{o}</span>;
        },
      },
      {
        header: "이름",
        accessorKey: "fullName",
        size: 120,
        cell: ({ row }) => (
          <span className="font-medium"><Highlight text={row.original.fullName ?? "-"} query={highlight} /></span>
        ),
      },
      {
        id: "link",
        enableSorting: false,
        header: "LI",
        size: 40,
        cell: ({ row }) => (
          <a
            href={row.original.linkedinUrl}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-blue-600 hover:underline"
            title="LinkedIn 프로필 열기"
          >
            🔗
          </a>
        ),
      },
      {
        header: "직군",
        accessorKey: "roleGroup",
        size: 110,
        cell: ({ row }) => (
          <RoleBadge
            role={row.original.roleGroup}
            confidence={row.original.roleGroupConfidence}
          />
        ),
      },
      {
        header: "하위직군",
        accessorKey: "roleSubGroup",
        size: 100,
        cell: ({ row }) => (
          <span className="text-xs"><Highlight text={row.original.roleSubGroup ?? "-"} query={highlight} /></span>
        ),
      },
      {
        header: "포지션",
        accessorFn: (row) => row.position ?? row.rawPosition ?? "",
        id: "position",
        size: 200,
        cell: ({ row }) => (
          <span className="truncate block w-full" title={row.original.position ?? row.original.rawPosition ?? ""}>
            <Highlight text={row.original.position ?? row.original.rawPosition ?? "-"} query={highlight} />
          </span>
        ),
      },
      {
        header: "회사",
        accessorFn: (row) => row.company ?? row.rawCompany ?? "",
        id: "company",
        size: 160,
        cell: ({ row }) => (
          <span className="truncate block w-full" title={row.original.company ?? row.original.rawCompany ?? ""}>
            <Highlight text={row.original.company ?? row.original.rawCompany ?? "-"} query={highlight} />
          </span>
        ),
      },
      {
        header: "연차",
        accessorFn: (row) => row.yearsMin ?? -1,
        id: "years",
        size: 60,
        cell: ({ row }) =>
          row.original.yearsMin != null ? `${row.original.yearsMin}년` : "-",
      },
      { header: "연락처", accessorKey: "phone", size: 120 },
      { header: "이메일", accessorKey: "email", size: 180 },
      {
        header: "대화",
        accessorFn: (row) => (row.hasChat ? 1 : 0),
        id: "hasChat",
        size: 50,
        cell: ({ row }) => (row.original.hasChat ? "✓" : ""),
      },
      {
        header: "키워드",
        accessorFn: (row) => row.keywords ?? "",
        id: "keywords",
        size: 200,
        cell: ({ row }) => {
          let kws: string[] = [];
          try {
            kws = row.original.keywords ? JSON.parse(row.original.keywords) : [];
          } catch {}
          return (
            <span className="truncate block w-full text-xs text-slate-600">
              <Highlight text={kws.slice(0, 4).join(", ")} query={highlight} />
            </span>
          );
        },
      },
      {
        header: "메모",
        accessorFn: (row) => row.notes ?? "",
        id: "notes",
        size: 120,
        cell: ({ row }) => (
          <span className="truncate block w-full text-xs text-slate-500">
            <Highlight text={row.original.notes ?? ""} query={highlight} />
          </span>
        ),
      },
    ],
    [selected, onToggleSelect, onSelectAll, people, highlight]
  );

  const [sorting, setSorting] = React.useState<SortingState>([]);

  const table = useReactTable({
    data: people,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    columnResizeMode: "onChange",
    enableColumnResizing: true,
  });

  const parentRef = useRef<HTMLDivElement>(null);
  const rows = table.getRowModel().rows;
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 36,
    overscan: 10,
  });

  return (
    <div
      ref={parentRef}
      className="flex-1 overflow-auto bg-white"
      style={{ contain: "strict" }}
    >
      <div style={{ minWidth: 1400 }}>
        <div className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 flex text-xs font-semibold text-slate-600">
          {table.getHeaderGroups()[0].headers.map((h) => (
            <div
              key={h.id}
              className="px-2 py-2 border-r border-slate-200 relative select-none"
              style={{ width: h.getSize() }}
            >
              <div
                className={h.column.getCanSort() ? "cursor-pointer flex items-center gap-1 hover:text-slate-900" : ""}
                onClick={h.column.getToggleSortingHandler()}
              >
                {flexRender(h.column.columnDef.header, h.getContext())}
                {h.column.getIsSorted() === "asc" && <span>▲</span>}
                {h.column.getIsSorted() === "desc" && <span>▼</span>}
              </div>
              {h.column.getCanResize() && (
                <div
                  onMouseDown={h.getResizeHandler()}
                  onTouchStart={h.getResizeHandler()}
                  onClick={(e) => e.stopPropagation()}
                  className={`absolute top-0 right-0 h-full w-1.5 cursor-col-resize hover:bg-blue-400 ${
                    h.column.getIsResizing() ? "bg-blue-500" : ""
                  }`}
                />
              )}
            </div>
          ))}
        </div>
        <div
          style={{
            height: virtualizer.getTotalSize(),
            position: "relative",
          }}
        >
          {virtualizer.getVirtualItems().map((vi) => {
            const row = rows[vi.index];
            return (
              <div
                key={row.id}
                className="flex text-sm border-b border-slate-100 hover:bg-blue-50 cursor-pointer"
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  right: 0,
                  transform: `translateY(${vi.start}px)`,
                  height: vi.size,
                }}
                onClick={() => onOpen(row.original.id)}
              >
                {row.getVisibleCells().map((cell) => (
                  <div
                    key={cell.id}
                    className="px-2 py-2 border-r border-slate-100 flex items-center overflow-hidden"
                    style={{ width: cell.column.getSize() }}
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
