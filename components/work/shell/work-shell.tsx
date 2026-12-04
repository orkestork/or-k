"use client";

import { usePathname } from "next/navigation";
import type { WorkUser } from "@/lib/work/auth/session";
import type { Notification } from "@/types/work/domain";
import { WORK_NAV } from "@/lib/work/navigation";
import { WorkSidebar } from "./work-sidebar";
import { canAccessHr, seesAll, seesFinance } from "@/lib/work/people";
import { WorkTopbar } from "./work-topbar";
import { NavTrailRecorder } from "./nav-trail";
import { Suspense } from "react";

function titleForPath(pathname: string): string {
  for (const group of WORK_NAV) {
    for (const item of group.items) {
      if (pathname === item.href || pathname.startsWith(item.href + "/")) {
        return item.label;
      }
    }
  }
  return "O R-K WORK";
}

export function WorkShell({
  user,
  notifications,
  children,
}: {
  user: WorkUser | null;
  notifications: Notification[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="grid min-h-dvh grid-cols-1 md:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh border-r border-border md:block">
        <WorkSidebar canSeeAll={seesAll(user)} canSeeFinance={seesFinance(user)} canSeeHr={canAccessHr(user)} />
      </aside>

      <div className="flex min-w-0 flex-col">
        <WorkTopbar user={user} title={titleForPath(pathname)} notifications={notifications} />
        <main className="min-w-0 flex-1 p-4 md:p-6 xl:px-10">{children}</main>
        <Suspense fallback={null}>
          <NavTrailRecorder />
        </Suspense>
      </div>
    </div>
  );
}
