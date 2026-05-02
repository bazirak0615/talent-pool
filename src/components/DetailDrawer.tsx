"use client";
// 우측 상세 드로어
import React, { useEffect, useRef, useState } from "react";
import { RoleBadge } from "./RoleBadge";

type Message = {
  id: number;
  sentAt: string | null;
  direction: string | null;
  fromName: string | null;
  toName: string | null;
  text: string;
};

export type PersonDetail = {
  id: number;
  linkedinUrl: string;
  owner: string;
  fullName: string | null;
  firstName: string | null;
  lastName: string | null;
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
  messages?: Message[];
};

const ROLES = ["스태프", "비즈니스", "개발", "제품", "C레벨"];

// 인라인 편집 컴포넌트
function EditableField({
  label,
  value,
  rawValue,
  onSave,
}: {
  label: string;
  value: string;
  rawValue?: string;
  onSave: (v: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  if (!editing) {
    return (
      <div>
        <div className="text-xs text-slate-500">{label}</div>
        <div
          className="cursor-pointer hover:bg-blue-50 rounded px-1 -mx-1 text-sm"
          onClick={() => { setDraft(value); setEditing(true); }}
          title="클릭하여 수정"
        >
          {value || "-"}
        </div>
        {rawValue && rawValue !== value && (
          <div className="text-xs text-slate-400 truncate" title={rawValue}>원본: {rawValue}</div>
        )}
      </div>
    );
  }

  return (
    <div>
      <div className="text-xs text-slate-500">{label}</div>
      <div className="flex gap-1">
        <input
          className="flex-1 rounded border border-blue-300 px-1 py-0.5 text-sm"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") { onSave(draft); setEditing(false); }
            if (e.key === "Escape") setEditing(false);
          }}
          autoFocus
        />
        <button className="text-xs text-blue-600" onClick={() => { onSave(draft); setEditing(false); }}>저장</button>
        <button className="text-xs text-slate-400" onClick={() => setEditing(false)}>취소</button>
      </div>
    </div>
  );
}

export function DetailDrawer({
  personId,
  onClose,
  onUpdated,
}: {
  personId: number | null;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const [person, setPerson] = useState<PersonDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [kwLoading, setKwLoading] = useState(false);
  const [showMessages, setShowMessages] = useState(false);
  const notesTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (personId == null) {
      setPerson(null);
      return;
    }
    setLoading(true);
    fetch(`/api/people/${personId}`)
      .then((r) => r.json())
      .then((p) => setPerson(p))
      .finally(() => setLoading(false));
  }, [personId]);

  useEffect(() => {
    if (personId == null) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [personId, onClose]);

  if (personId == null) return null;

  const patch = async (body: Record<string, unknown>) => {
    if (!person) return;
    await fetch(`/api/people/${person.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    onUpdated();
  };

  const onNotesChange = (v: string) => {
    if (!person) return;
    setPerson({ ...person, notes: v });
    if (notesTimer.current) clearTimeout(notesTimer.current);
    notesTimer.current = setTimeout(() => {
      patch({ notes: v });
    }, 800);
  };

  const generateKeywords = async () => {
    if (!person) return;
    setKwLoading(true);
    try {
      const res = await fetch(`/api/people/${person.id}/keywords`);
      const json = await res.json();
      if (json.keywords) {
        setPerson({ ...person, keywords: JSON.stringify(json.keywords) });
        onUpdated();
      }
    } finally {
      setKwLoading(false);
    }
  };

  let keywordList: string[] = [];
  if (person?.keywords) {
    try {
      keywordList = JSON.parse(person.keywords);
    } catch {}
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div className="relative h-full w-[520px] bg-white shadow-xl overflow-y-auto">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="font-semibold">상세 정보</div>
          <button
            className="text-slate-500 hover:text-slate-800"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        {loading || !person ? (
          <div className="p-4 text-sm text-slate-500">불러오는 중…</div>
        ) : (
          <div className="p-4 space-y-5">
            <div>
              <div className="text-xs text-slate-500">{person.owner}</div>
              <div className="text-xl font-semibold">
                {person.fullName || "(이름 없음)"}
              </div>
              <a
                href={person.linkedinUrl}
                target="_blank"
                rel="noreferrer"
                className="text-sm text-blue-600 hover:underline break-all"
              >
                {person.linkedinUrl}
              </a>
            </div>

            <div className="grid grid-cols-2 gap-3 text-sm">
              <EditableField
                label="포지션"
                value={person.position ?? ""}
                rawValue={person.rawPosition ?? undefined}
                onSave={(v) => { setPerson({ ...person, position: v }); patch({ position: v }); }}
              />
              <EditableField
                label="회사"
                value={person.company ?? person.rawCompany ?? ""}
                rawValue={person.rawCompany ?? undefined}
                onSave={(v) => { setPerson({ ...person, company: v }); patch({ company: v }); }}
              />
              <EditableField
                label="연차"
                value={person.yearsMin != null ? String(person.yearsMin) : ""}
                onSave={(v) => {
                  const n = parseInt(v, 10);
                  const val = Number.isFinite(n) ? n : null;
                  setPerson({ ...person, yearsMin: val, yearsMax: val });
                  patch({ yearsMin: val, yearsMax: val });
                }}
              />
              <EditableField
                label="하위직군"
                value={person.roleSubGroup ?? ""}
                onSave={(v) => { setPerson({ ...person, roleSubGroup: v }); patch({ roleSubGroup: v }); }}
              />
              <EditableField
                label="전화"
                value={person.phone ?? ""}
                onSave={(v) => { setPerson({ ...person, phone: v }); patch({ phone: v }); }}
              />
              <EditableField
                label="이메일"
                value={person.email ?? ""}
                onSave={(v) => { setPerson({ ...person, email: v }); patch({ email: v }); }}
              />
            </div>

            <div>
              <div className="text-xs text-slate-500 mb-1">직군</div>
              <div className="flex items-center gap-2">
                <RoleBadge
                  role={person.roleGroup}
                  confidence={person.roleGroupConfidence}
                />
                <select
                  className="rounded border border-slate-300 px-2 py-1 text-sm"
                  value={person.roleGroup ?? ""}
                  onChange={(e) => {
                    setPerson({ ...person, roleGroup: e.target.value });
                    patch({ roleGroup: e.target.value });
                  }}
                >
                  <option value="">(선택)</option>
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <KeywordEditor
              keywords={keywordList}
              kwLoading={kwLoading}
              onGenerate={generateKeywords}
              onSave={(kws) => {
                setPerson({ ...person, keywords: JSON.stringify(kws) });
                patch({ keywords: kws });
              }}
            />

            <div>
              <div className="text-xs text-slate-500 mb-1">메모 (자동 저장)</div>
              <textarea
                className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
                rows={4}
                value={person.notes ?? ""}
                onChange={(e) => onNotesChange(e.target.value)}
              />
            </div>

            <div>
              <button
                className="rounded border border-slate-300 bg-slate-50 px-3 py-1 text-sm hover:bg-slate-100"
                onClick={() =>
                  alert(
                    "연차 최신화는 Sales Navigator CSV 업로드로 수행됩니다. 관리자 페이지에서 CSV를 업로드해주세요."
                  )
                }
              >
                연차 최신화
              </button>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <button
                  className="text-sm text-blue-600 hover:underline"
                  onClick={() => setShowMessages((v) => !v)}
                >
                  대화 타임라인 ({person.messages?.length ?? 0}건){" "}
                  {showMessages ? "▲" : "▼"}
                </button>
                {person.messages && person.messages.length > 0 && (() => {
                  const latest = person.messages.find((m) => m.sentAt);
                  if (!latest?.sentAt) return null;
                  const d = new Date(latest.sentAt);
                  const str = `${String(d.getFullYear()).slice(2)}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
                  return <span className="text-xs text-slate-400">마지막 대화 {str}</span>;
                })()}
              </div>
              {showMessages && (
                <div className="mt-2 space-y-2 max-h-80 overflow-y-auto rounded border border-slate-200 p-2">
                  {(person.messages ?? []).map((m) => (
                    <div key={m.id} className="text-xs">
                      <div className="text-slate-400">
                        {m.sentAt ? new Date(m.sentAt).toLocaleString() : "-"}{" "}
                        {m.fromName ? `· ${m.fromName}` : ""}
                      </div>
                      <div className="whitespace-pre-wrap">{m.text}</div>
                    </div>
                  ))}
                  {(!person.messages || person.messages.length === 0) && (
                    <div className="text-xs text-slate-400">대화 없음</div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function KeywordEditor({
  keywords,
  kwLoading,
  onGenerate,
  onSave,
}: {
  keywords: string[];
  kwLoading: boolean;
  onGenerate: () => void;
  onSave: (kws: string[]) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  const startEdit = () => {
    setDraft(keywords.join(", "));
    setEditing(true);
  };

  const save = () => {
    const kws = draft.split(/[,、，]/).map((s) => s.trim()).filter(Boolean);
    onSave(kws);
    setEditing(false);
  };

  const removeKeyword = (idx: number) => {
    const kws = [...keywords];
    kws.splice(idx, 1);
    onSave(kws);
  };

  return (
    <div>
      <div className="flex items-center justify-between">
        <div className="text-xs text-slate-500">키워드</div>
        <div className="flex gap-2">
          <button
            className="text-xs text-slate-600 hover:underline"
            onClick={startEdit}
          >
            수정
          </button>
          <button
            disabled={kwLoading}
            className="text-xs text-blue-600 hover:underline disabled:text-slate-400"
            onClick={onGenerate}
          >
            {kwLoading ? "생성 중…" : keywords.length > 0 ? "재생성" : "키워드 생성"}
          </button>
        </div>
      </div>

      {editing ? (
        <div className="mt-1">
          <input
            className="w-full rounded border border-blue-300 px-2 py-1 text-sm"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") save();
              if (e.key === "Escape") setEditing(false);
            }}
            placeholder="쉼표로 구분 (예: 이커머스, B2B, SEO)"
            autoFocus
          />
          <div className="flex gap-1 mt-1">
            <button className="text-xs text-blue-600" onClick={save}>저장</button>
            <button className="text-xs text-slate-400" onClick={() => setEditing(false)}>취소</button>
          </div>
        </div>
      ) : (
        <div className="mt-1 flex flex-wrap gap-1">
          {keywords.length === 0 ? (
            <span className="text-sm text-slate-400">없음</span>
          ) : (
            keywords.map((k, i) => (
              <span
                key={i}
                className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs group flex items-center gap-1"
              >
                {k}
                <button
                  className="text-slate-300 hover:text-red-500 hidden group-hover:inline"
                  onClick={() => removeKeyword(i)}
                  title="삭제"
                >
                  x
                </button>
              </span>
            ))
          )}
        </div>
      )}
    </div>
  );
}
