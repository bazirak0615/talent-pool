"use client";
// 관리자 페이지 — CSV 업로드 / 동기화 / 정규화 진행률
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { UserMenu } from "@/components/UserMenu";

export default function AdminPage() {
  const [progress, setProgress] = useState<{
    total: number;
    done: number;
    remaining: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);

  const refresh = async () => {
    const res = await fetch("/api/normalize");
    setProgress(await res.json());
  };
  useEffect(() => {
    refresh();
  }, []);

  const append = (s: string) => setLog((l) => [s, ...l].slice(0, 30));

  const runSync = async () => {
    setBusy(true);
    append("시트 동기화 시작…");
    try {
      const res = await fetch("/api/sync", { method: "POST" });
      const json = await res.json();
      append(
        `동기화 완료: upsert ${json.upserted}, 메시지 ${json.messagesInserted}` +
          (json.errors?.length ? ` / 에러 ${json.errors.length}` : "")
      );
      if (json.errors?.length) {
        for (const e of json.errors.slice(0, 5)) append(`⚠ ${e}`);
      }
      refresh();
    } catch (e) {
      append(`동기화 실패: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const runOneBatch = async () => {
    setBusy(true);
    append("정규화 1배치 실행…");
    try {
      const res = await fetch("/api/normalize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batch: 200 }),
      });
      const json = await res.json();
      append(
        `처리 ${json.processed} / 실패 ${json.failed} / 남은 ${json.remaining}`
      );
      refresh();
    } finally {
      setBusy(false);
    }
  };

  const stopRef = React.useRef(false);

  const runAutoLoop = async () => {
    setBusy(true);
    stopRef.current = false;
    append("자동 정규화 시작…");
    let totalProcessed = 0;
    let totalFailed = 0;
    let remaining = progress?.remaining ?? 0;
    let round = 0;

    while (!stopRef.current) {
      round++;
      try {
        const res = await fetch("/api/normalize", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ batch: 100 }),
        });
        const json = await res.json();
        totalProcessed += json.processed ?? 0;
        totalFailed += json.failed ?? 0;
        remaining = json.remaining ?? 0;

        if (round % 5 === 0 || json.remaining === 0) {
          append(`진행 중: ${totalProcessed}명 완료 / 실패 ${totalFailed} / 남은 ${remaining}`);
        }
        refresh();

        if (json.processed === 0 || json.remaining === 0) {
          append(`자동 정규화 완료! 총 ${totalProcessed}명 처리 / 실패 ${totalFailed} / 남은 ${remaining}`);
          break;
        }
      } catch (e) {
        append(`배치 ${round} 실패: ${(e as Error).message} — 5초 후 재시도…`);
        await new Promise((r) => setTimeout(r, 5000));
      }
    }

    if (stopRef.current) {
      append(`자동 정규화 중단됨. ${totalProcessed}명 처리 완료.`);
    }
    setBusy(false);
  };

  const stopAutoLoop = () => {
    stopRef.current = true;
    append("중단 요청됨… 현재 배치 완료 후 멈춥니다.");
  };

  const uploadCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    append(`CSV 업로드 중: ${file.name}`);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload-csv", { method: "POST", body: fd });
      const json = await res.json();
      append(
        `CSV 처리: 총 ${json.total} / 갱신 ${json.updated} / 신규 ${json.created} / 스킵 ${json.skipped}`
      );
    } catch (err) {
      append(`CSV 실패: ${(err as Error).message}`);
    } finally {
      setBusy(false);
      e.target.value = "";
    }
  };

  return (
    <div className="max-w-3xl mx-auto p-6 space-y-6">
      <div className="flex items-center gap-4">
        <h1 className="text-2xl font-bold">관리자</h1>
        <Link href="/" className="text-sm text-blue-600 hover:underline">
          ← 메인으로
        </Link>
        <div className="ml-auto">
          <UserMenu />
        </div>
      </div>

      <section className="rounded border border-slate-200 bg-white p-4 space-y-3">
        <h2 className="font-semibold">Google OAuth</h2>
        <p className="text-sm text-slate-600">
          최초 1회 동의가 필요합니다. 아래 버튼을 누르면 구글 로그인으로
          이동합니다.
        </p>
        <a
          href="/api/auth/google"
          className="inline-block rounded bg-blue-600 text-white px-3 py-1.5 text-sm hover:bg-blue-500"
        >
          구글 시트 권한 동의하기
        </a>
      </section>

      <section className="rounded border border-slate-200 bg-white p-4 space-y-3">
        <h2 className="font-semibold">시트 동기화</h2>
        <button
          disabled={busy}
          className="rounded bg-slate-800 text-white px-3 py-1.5 text-sm hover:bg-slate-700 disabled:bg-slate-400"
          onClick={runSync}
        >
          두 시트 동기화 실행
        </button>
      </section>

      <section className="rounded border border-slate-200 bg-white p-4 space-y-3">
        <h2 className="font-semibold">LLM 분할 정규화</h2>
        {progress && (
          <div className="text-sm text-slate-600">
            진행률: {progress.done} / {progress.total} (남은 {progress.remaining}
            )
            <div className="mt-1 h-2 w-full rounded bg-slate-200">
              <div
                className="h-2 rounded bg-emerald-500"
                style={{
                  width: `${
                    progress.total
                      ? Math.floor((progress.done / progress.total) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>
        )}
        <div className="flex gap-2">
          {!busy ? (
            <button
              className="rounded bg-emerald-600 text-white px-3 py-1.5 text-sm hover:bg-emerald-500"
              onClick={runAutoLoop}
            >
              전체 자동 정규화 (한 번에 끝까지)
            </button>
          ) : (
            <button
              className="rounded bg-red-600 text-white px-3 py-1.5 text-sm hover:bg-red-500"
              onClick={stopAutoLoop}
            >
              정규화 중단
            </button>
          )}
          <button
            disabled={busy}
            className="rounded bg-slate-600 text-white px-3 py-1.5 text-sm hover:bg-slate-500 disabled:bg-slate-400"
            onClick={runOneBatch}
          >
            1배치 (100명) 실행
          </button>
        </div>
        <button
          disabled={busy}
          className="rounded bg-red-100 text-red-700 px-3 py-1.5 text-xs hover:bg-red-200 disabled:bg-slate-200"
          onClick={async () => {
            if (!confirm("정규화 결과를 전부 리셋합니다. 진행할까요?")) return;
            setBusy(true);
            append("정규화 리셋 중…");
            const res = await fetch("/api/normalize", { method: "DELETE" });
            const json = await res.json();
            append(`리셋 완료: ${json.personsReset}명 초기화, 캐시 ${json.cacheCleared}건 삭제`);
            refresh();
            setBusy(false);
          }}
        >
          정규화 전체 리셋
        </button>
        <p className="text-xs text-slate-500">
          Claude Haiku 배치 정규화 (10명씩 묶어 API 1회 호출). &quot;전체 자동 정규화&quot;를 누르면 끝까지 자동 진행됩니다.
        </p>
      </section>

      <section className="rounded border border-slate-200 bg-white p-4 space-y-3">
        <h2 className="font-semibold">키워드 생성 (프로필 기반)</h2>
        <KeywordSection busy={busy} setBusy={setBusy} append={append} />
      </section>

      <section className="rounded border border-slate-200 bg-white p-4 space-y-3">
        <h2 className="font-semibold">Sales Navigator CSV 업로드</h2>
        <input
          type="file"
          accept=".csv"
          disabled={busy}
          onChange={uploadCsv}
          className="text-sm"
        />
        <p className="text-xs text-slate-500">
          기존 사람은 rawProfile/연차가 최신화되고, 매칭되지 않은 행은 신규
          인물(owner=기타)로 추가됩니다.
        </p>
      </section>

      <section className="rounded border border-slate-200 bg-white p-4">
        <h2 className="font-semibold mb-2">로그</h2>
        <div className="text-xs font-mono whitespace-pre-wrap space-y-1 max-h-60 overflow-y-auto">
          {log.length === 0 ? (
            <div className="text-slate-400">비어있음</div>
          ) : (
            log.map((l, i) => <div key={i}>{l}</div>)
          )}
        </div>
      </section>
    </div>
  );
}

function KeywordSection({
  busy,
  setBusy,
  append,
}: {
  busy: boolean;
  setBusy: (b: boolean) => void;
  append: (s: string) => void;
}) {
  const [kwProgress, setKwProgress] = useState<{ total: number; done: number; remaining: number } | null>(null);
  const stopRef = React.useRef(false);

  const refreshKw = async () => {
    const res = await fetch("/api/generate-keywords");
    setKwProgress(await res.json());
  };

  useEffect(() => { refreshKw(); }, []);

  const runAutoKeywords = async () => {
    setBusy(true);
    stopRef.current = false;
    append("키워드 자동 생성 시작…");
    let totalProcessed = 0;
    let round = 0;

    while (!stopRef.current) {
      round++;
      try {
        const res = await fetch("/api/generate-keywords", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ batch: 100 }),
        });
        const json = await res.json();
        totalProcessed += json.processed ?? 0;

        if (round % 3 === 0 || json.remaining === 0) {
          append(`키워드: ${totalProcessed}명 완료 / 남은 ${json.remaining}`);
        }
        refreshKw();

        if (json.processed === 0 || json.remaining === 0) {
          append(`키워드 생성 완료! 총 ${totalProcessed}명`);
          break;
        }
      } catch (e) {
        append(`키워드 배치 실패: ${(e as Error).message} — 5초 후 재시도`);
        await new Promise((r) => setTimeout(r, 5000));
      }
    }

    if (stopRef.current) append(`키워드 생성 중단. ${totalProcessed}명 처리.`);
    setBusy(false);
  };

  return (
    <>
      {kwProgress && (
        <div className="text-sm text-slate-600">
          진행률: {kwProgress.done} / {kwProgress.total} (남은 {kwProgress.remaining})
          <div className="mt-1 h-2 w-full rounded bg-slate-200">
            <div
              className="h-2 rounded bg-blue-500"
              style={{ width: `${kwProgress.total ? Math.floor((kwProgress.done / kwProgress.total) * 100) : 0}%` }}
            />
          </div>
        </div>
      )}
      <div className="flex gap-2">
        {!busy ? (
          <button
            className="rounded bg-blue-600 text-white px-3 py-1.5 text-sm hover:bg-blue-500"
            onClick={runAutoKeywords}
          >
            전체 키워드 생성
          </button>
        ) : (
          <button
            className="rounded bg-red-600 text-white px-3 py-1.5 text-sm hover:bg-red-500"
            onClick={() => { stopRef.current = true; append("키워드 중단 요청…"); }}
          >
            키워드 중단
          </button>
        )}
        <button
          disabled={busy}
          className="rounded bg-red-100 text-red-700 px-3 py-1.5 text-xs hover:bg-red-200 disabled:bg-slate-200"
          onClick={async () => {
            if (!confirm("키워드를 전부 리셋합니다. 진행할까요?")) return;
            setBusy(true);
            const res = await fetch("/api/generate-keywords", { method: "DELETE" });
            const json = await res.json();
            append(`키워드 리셋: ${json.reset}명`);
            refreshKw();
            setBusy(false);
          }}
        >
          키워드 리셋
        </button>
      </div>
      <p className="text-xs text-slate-500">
        프로필이 있는 인물의 경력/스킬을 분석해 핵심 역량 키워드 5개를 생성합니다. (10명씩 배치)
      </p>
    </>
  );
}
