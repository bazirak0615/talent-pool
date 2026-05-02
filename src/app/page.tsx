"use client";
// 메인 페이지 — 리스트뷰 + 필터 + 상세 드로어
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Filters, FilterState, EMPTY_FILTER } from "@/components/Filters";
import { ListView, PersonRow } from "@/components/ListView";
import { DetailDrawer } from "@/components/DetailDrawer";
import { ExportButton } from "@/components/ExportButton";
import { UserMenu } from "@/components/UserMenu";
import Link from "next/link";

export default function Page() {
  const [filter, setFilter] = useState<FilterState>(EMPTY_FILTER);
  const [people, setPeople] = useState<PersonRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [openId, setOpenId] = useState<number | null>(null);
  const composingRef = useRef(false);
  const fetchIdRef = useRef(0);
  const [syncing, setSyncing] = useState(false);
  const [normalizing, setNormalizing] = useState(false);
  const [msg, setMsg] = useState<string>("");

  const fetchPeople = useCallback(async () => {
    const thisId = ++fetchIdRef.current;
    setLoading(true);
    const params = new URLSearchParams();
    if (filter.q) params.set("q", filter.q);
    for (const o of filter.owners) params.append("owner", o);
    for (const r of filter.roles) params.append("role", r);
    for (const s of filter.subRoles) params.append("subRole", s);
    if (filter.company) params.set("company", filter.company);
    if (filter.yearsMin) params.set("yearsMin", filter.yearsMin);
    if (filter.yearsMax) params.set("yearsMax", filter.yearsMax);
    if (filter.hasChat) params.set("hasChat", "1");
    if (filter.hasPhone) params.set("hasPhone", "1");
    if (filter.hasEmail) params.set("hasEmail", "1");
    if (filter.hasNotes) params.set("hasNotes", "1");
    try {
      const res = await fetch(`/api/people?${params.toString()}`);
      const json = await res.json();
      // 오래된 응답은 무시
      if (thisId === fetchIdRef.current) {
        setPeople(json.people ?? []);
      }
    } finally {
      if (thisId === fetchIdRef.current) {
        setLoading(false);
      }
    }
  }, [filter]);

  useEffect(() => {
    setSelected(new Set());
    const t = setTimeout(() => {
      if (!composingRef.current) fetchPeople();
    }, 300);
    return () => clearTimeout(t);
  }, [fetchPeople]);

  const toggleSelect = useCallback((id: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const selectAll = useCallback((ids: number[], selectAll: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (selectAll) {
        for (const id of ids) next.add(id);
      } else {
        for (const id of ids) next.delete(id);
      }
      return next;
    });
  }, []);

  const runSync = async () => {
    setSyncing(true);
    setMsg("시트 동기화 중…");
    try {
      const res = await fetch("/api/sync", { method: "POST" });
      const json = await res.json();
      setMsg(
        `동기화 완료: ${json.upserted ?? 0}건 upsert, 메시지 ${
          json.messagesInserted ?? 0
        }건${json.errors?.length ? ` / 에러 ${json.errors.length}건` : ""}`
      );
      fetchPeople();
    } catch (e) {
      setMsg(`동기화 실패: ${(e as Error).message}`);
    } finally {
      setSyncing(false);
    }
  };

  const runNormalize = async () => {
    setNormalizing(true);
    setMsg("정규화 배치 실행 중…");
    try {
      const res = await fetch("/api/normalize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batch: 50 }),
      });
      const json = await res.json();
      setMsg(
        `정규화: 처리 ${json.processed}, 실패 ${json.failed}, 남은 ${json.remaining}건`
      );
      fetchPeople();
    } catch (e) {
      setMsg(`정규화 실패: ${(e as Error).message}`);
    } finally {
      setNormalizing(false);
    }
  };

  // 현재 보이는 인원 중 선택된 것만
  const selectedIds = useMemo(() => people.filter((p) => selected.has(p.id)).map((p) => p.id), [selected, people]);
  const visibleIds = useMemo(() => people.map((p) => p.id), [people]);

  return (
    <div className="h-screen flex flex-col">
      <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3">
        <div className="text-lg font-bold">ACME 1촌 인재풀</div>
        <Link
          href="/admin"
          className="text-sm text-blue-600 hover:underline"
        >
          관리자
        </Link>
        <div className="flex-1">
          <input
            className="w-full rounded border border-slate-300 px-3 py-1.5 text-sm"
            placeholder="이름/회사/포지션/키워드/메모 검색"
            value={filter.q}
            onChange={(e) => setFilter({ ...filter, q: e.target.value })}
            onCompositionStart={() => { composingRef.current = true; }}
            onCompositionEnd={() => {
              composingRef.current = false;
              // 조합 완료 후 현재 filter로 검색 트리거
              fetchPeople();
            }}
          />
        </div>
        <button
          disabled={syncing}
          className="rounded bg-slate-800 text-white px-3 py-1.5 text-sm hover:bg-slate-700 disabled:bg-slate-400"
          onClick={runSync}
        >
          {syncing ? "동기화 중…" : "시트 동기화"}
        </button>
        <button
          disabled={normalizing}
          className="rounded bg-emerald-600 text-white px-3 py-1.5 text-sm hover:bg-emerald-500 disabled:bg-slate-400"
          onClick={runNormalize}
        >
          {normalizing ? "정규화 중…" : "정규화 계속"}
        </button>
        <ExportButton
          label={`JSON 추출 (선택 ${selectedIds.length})`}
          ids={selectedIds}
        />
        <ExportButton label="JSON 추출 (현재 결과)" ids={visibleIds} />
        <UserMenu />
      </header>

      {msg && (
        <div className="bg-yellow-50 text-yellow-900 text-xs px-4 py-1 border-b border-yellow-200">
          {msg}
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">
        <Filters value={filter} onChange={setFilter} />
        <main className="flex-1 flex flex-col">
          <div className="bg-slate-50 px-4 py-1 text-xs text-slate-500 border-b border-slate-200">
            {loading ? "불러오는 중…" : `총 ${people.length}명`}
          </div>
          <ListView
            people={people}
            selected={selected}
            onToggleSelect={toggleSelect}
            onSelectAll={selectAll}
            onOpen={(id) => setOpenId(id)}
            highlight={filter.q || filter.company}
          />
        </main>
      </div>

      <DetailDrawer
        personId={openId}
        onClose={() => setOpenId(null)}
        onUpdated={fetchPeople}
      />
    </div>
  );
}
