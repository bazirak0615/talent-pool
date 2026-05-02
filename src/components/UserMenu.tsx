"use client";

import { signOut, useSession } from "next-auth/react";

export function UserMenu() {
  const { data: session, status } = useSession();
  if (status !== "authenticated") return null;

  return (
    <div className="flex items-center gap-2 text-xs text-slate-600 shrink-0">
      <span className="truncate max-w-[160px]" title={session.user?.email ?? ""}>
        {session.user?.email ?? ""}
      </span>
      <button
        type="button"
        onClick={() => signOut({ callbackUrl: "/" })}
        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs hover:bg-slate-50"
      >
        로그아웃
      </button>
    </div>
  );
}
