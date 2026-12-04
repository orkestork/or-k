import type { Metadata } from "next";
import Link from "next/link";
import { ReviewDecision } from "./review-decision";
import { getReviewFileUrls } from "@/lib/work/data";
import { CheckCircle2 } from "lucide-react";
import {
  getClients,
  getRequests,
  getSessionUser,
  getUsers,
} from "@/lib/work/data";
import { mustApprove } from "@/lib/work/people";
import { PageHeader } from "@/components/work/shared/page-header";
import { EmptyState } from "@/components/work/shared/empty-state";
import { RequestList } from "@/components/work/requests/request-list";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/work/ui/card";

export const metadata: Metadata = { title: "Approvals · O R-K WORK" };

const REVIEW = ["copy_review", "creative_review", "account_review", "client_review"] as const;

export default async function ApprovalsPage() {
  const [requests, clients, users, me] = await Promise.all([
    getRequests(),
    getClients(),
    getUsers(),
    getSessionUser(),
  ]);

  const inReview = requests.filter((r) =>
    (REVIEW as readonly string[]).includes(r.state),
  );
  const subOf = (id: string) => users.find((u) => u.id === id)?.away?.substituteId;
  const forMe = inReview.filter((r) => mustApprove(r, me, subOf));
  const others = inReview.filter((r) => !mustApprove(r, me, subOf));

  const files = await getReviewFileUrls(forMe.flatMap((request) => request.versions.at(-1)?.id ?? []));

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Aprobaciones"
        description="Piezas esperando una decisión en alguna etapa de revisión."
      />

      {inReview.length === 0 ? (
        <EmptyState icon={CheckCircle2} title="Nada en revisión ahora mismo" />
      ) : (
        <div className="flex flex-col gap-4">
          <Card className="gap-0 py-0">
            <CardHeader className="border-b border-border py-3">
              <CardTitle className="text-sm">
                Para ti · {forMe.length}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {forMe.length ? (
                <ul className="divide-y divide-border">
                  {forMe.map((request) => {
                    const version = request.versions.at(-1);
                    const url = version && (files.get(version.id) ?? version.fileUrl);
                    return <li key={request.id} className="space-y-3 p-4">
                      <Link className="font-medium hover:underline" href={`/work/requests/${request.id}`}>{request.title}</Link>
                      <div className="space-y-1 text-sm text-muted-foreground">
                        {version ? <>
                          <p>{version.label} · {version.fileName}</p>
                          {version.note && <p className="whitespace-pre-wrap">{version.note}</p>}
                          {url && <a className="inline-block text-primary underline" href={url} target="_blank" rel="noreferrer">Abrir archivo</a>}
                        </> : <p>Sin archivo adjunto. Abre la solicitud para revisar el contenido.</p>}
                      </div>
                      <ReviewDecision key={request.state + (version?.id ?? "")} id={request.id} versionId={version?.id ?? null} stage={request.state} />
                    </li>;
                  })}
                </ul>
              ) : (
                <p className="p-4 text-sm text-muted-foreground">
                  Nada requiere tu aprobación.
                </p>
              )}
            </CardContent>
          </Card>

          <Card className="gap-0 py-0">
            <CardHeader className="border-b border-border py-3">
              <CardTitle className="text-sm">
                En otras revisiones · {others.length}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <RequestList requests={others} clients={clients} users={users} />
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
