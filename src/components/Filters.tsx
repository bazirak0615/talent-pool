"use client";
// 좌측 사이드바 필터
import React, { useEffect, useState } from "react";

export type FilterState = {
  q: string;
  owners: string[];
  roles: string[];
  subRoles: string[];
  company: string;
  yearsMin: string;
  yearsMax: string;
  hasChat: boolean;
  hasPhone: boolean;
  hasEmail: boolean;
  hasNotes: boolean;
};

export const EMPTY_FILTER: FilterState = {
  q: "",
  owners: [],
  roles: [],
  subRoles: [],
  company: "",
  yearsMin: "",
  yearsMax: "",
  hasChat: false,
  hasPhone: false,
  hasEmail: false,
  hasNotes: false,
};

const OWNERS = ["홍길동", "홍길동2"];
const ROLES = ["스태프", "비즈니스", "개발", "제품", "C레벨"];

type SubRoleMap = Record<string, { name: string; count: number }[]>;

export function Filters({
  value,
  onChange,
}: {
  value: FilterState;
  onChange: (f: FilterState) => void;
}) {
  const [subRoleMap, setSubRoleMap] = useState<SubRoleMap>({});

  useEffect(() => {
    fetch("/api/people/sub-roles")
      .then((r) => r.json())
      .then(setSubRoleMap)
      .catch(() => {});
  }, []);

  const toggleRole = (r: string) => {
    const has = value.roles.includes(r);
    const newRoles = has ? value.roles.filter((x) => x !== r) : [...value.roles, r];
    // 대분류 해제 시 해당 하위직군도 해제
    const removedSubRoles = has
      ? (subRoleMap[r] ?? []).map((s) => s.name)
      : [];
    const newSubRoles = removedSubRoles.length
      ? value.subRoles.filter((s) => !removedSubRoles.includes(s))
      : value.subRoles;
    onChange({ ...value, roles: newRoles, subRoles: newSubRoles });
  };

  const toggleSubRole = (s: string) => {
    const has = value.subRoles.includes(s);
    onChange({
      ...value,
      subRoles: has ? value.subRoles.filter((x) => x !== s) : [...value.subRoles, s],
    });
  };

  // 대분류 선택 시에만 해당 하위직군 표시
  const visibleSubRoles: { name: string; count: number }[] = [];
  if (value.roles.length > 0) {
    for (const role of value.roles) {
      for (const sub of subRoleMap[role] ?? []) {
        visibleSubRoles.push(sub);
      }
    }
  }

  return (
    <aside className="w-64 shrink-0 border-r border-slate-200 bg-white p-4 space-y-5 overflow-y-auto">
      <div>
        <div className="text-xs font-semibold text-slate-500 mb-1">계정</div>
        <div className="space-y-1">
          {OWNERS.map((o) => (
            <label key={o} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={value.owners.includes(o)}
                onChange={() => {
                  const has = value.owners.includes(o);
                  onChange({
                    ...value,
                    owners: has ? value.owners.filter((x) => x !== o) : [...value.owners, o],
                  });
                }}
              />
              {o}
            </label>
          ))}
        </div>
      </div>

      <div>
        <div className="text-xs font-semibold text-slate-500 mb-1">직군</div>
        <div className="space-y-1">
          {ROLES.map((r) => (
            <label key={r} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={value.roles.includes(r)}
                onChange={() => toggleRole(r)}
              />
              {r}
            </label>
          ))}
        </div>
      </div>

      {visibleSubRoles.length > 0 && (
        <div>
          <div className="text-xs font-semibold text-slate-500 mb-1">하위직군</div>
          <div className="space-y-1 max-h-48 overflow-y-auto">
            {visibleSubRoles.map((s) => (
              <label key={s.name} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={value.subRoles.includes(s.name)}
                  onChange={() => toggleSubRole(s.name)}
                />
                <span>{s.name}</span>
                <span className="text-xs text-slate-400">({s.count})</span>
              </label>
            ))}
          </div>
        </div>
      )}

      <div>
        <label className="text-xs font-semibold text-slate-500">회사 검색</label>
        <input
          className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm"
          placeholder="회사명 일부"
          value={value.company}
          onChange={(e) => onChange({ ...value, company: e.target.value })}
        />
      </div>

      <div>
        <div className="text-xs font-semibold text-slate-500 mb-1">연차</div>
        <div className="flex items-center gap-1">
          <input
            type="number"
            className="w-16 rounded border border-slate-300 px-2 py-1 text-sm"
            placeholder="최소"
            value={value.yearsMin}
            onChange={(e) => onChange({ ...value, yearsMin: e.target.value })}
          />
          <span className="text-slate-400">~</span>
          <input
            type="number"
            className="w-16 rounded border border-slate-300 px-2 py-1 text-sm"
            placeholder="최대"
            value={value.yearsMax}
            onChange={(e) => onChange({ ...value, yearsMax: e.target.value })}
          />
        </div>
      </div>

      <div className="space-y-1">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={value.hasChat}
            onChange={(e) => onChange({ ...value, hasChat: e.target.checked })}
          />
          대화 기록 있음
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={value.hasPhone}
            onChange={(e) => onChange({ ...value, hasPhone: e.target.checked })}
          />
          전화번호 있음
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={value.hasEmail}
            onChange={(e) => onChange({ ...value, hasEmail: e.target.checked })}
          />
          이메일 있음
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={value.hasNotes}
            onChange={(e) => onChange({ ...value, hasNotes: e.target.checked })}
          />
          메모 있음
        </label>
      </div>

      <button
        className="w-full rounded border border-slate-300 bg-slate-50 px-2 py-1 text-sm hover:bg-slate-100"
        onClick={() => onChange(EMPTY_FILTER)}
      >
        필터 초기화
      </button>
    </aside>
  );
}
