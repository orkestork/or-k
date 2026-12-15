"use client";

import { useRef, useState, useTransition } from "react";
import { FileText, Paperclip, X } from "lucide-react";
import { Button } from "@/components/work/ui/button";
import { createClient } from "@/lib/work/supabase/client";
import { commitmentFileTypes, commitmentFilesBucket, maxCommitmentFileBytes, maxCommitmentFiles, type CommitmentFile, type FollowupItem } from "@/lib/work/implementation-followup";
import { attachCommitmentFile, removeCommitmentFile, reviewCommitment } from "./actions";

const accept = Object.keys(commitmentFileTypes).map((ext) => "." + ext).join(",");

export function CommitmentFiles({ item, files, clientId, canUpload, canRemoveAny }: {
  item: FollowupItem;
  files: CommitmentFile[];
  clientId?: string;
  canUpload: boolean;
  canRemoveAny: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const open = item.status === "pending" || item.status === "in_progress";
  const uploadable = canUpload && clientId && item.side === "client" && open;
  if (!files.length && !uploadable) return null;

  function upload(list: FileList | null) {
    const chosen = Array.from(list ?? []);
    if (input.current) input.current.value = "";
    if (!chosen.length || !clientId) return;
    if (files.length + chosen.length > maxCommitmentFiles || chosen.some((file) => file.size < 1 ||
      file.size > maxCommitmentFileBytes || file.name.length > 255 ||
      !commitmentFileTypes[file.name.split(".").pop()?.toLowerCase() ?? ""])) {
      setMessage(`Puedes dejar hasta ${maxCommitmentFiles} documentos o imágenes de hasta 50 MB cada uno (PDF, Office, imágenes, ZIP/RAR/7z, XML, MP4/MOV, texto).`);
      return;
    }
    setMessage(null);
    startTransition(async () => {
      const bucket = createClient().storage.from(commitmentFilesBucket);
      for (const [index, source] of chosen.entries()) {
        setProgress(`Subiendo ${index + 1} de ${chosen.length}: ${source.name}`);
        const path = `${clientId}/${item.publication_id}/${crypto.randomUUID()}`;
        const contentType = commitmentFileTypes[source.name.split(".").pop()!.toLowerCase()];
        const { error } = await bucket.upload(path, source, { contentType });
        if (error) {
          setProgress(null);
          setMessage(/maximum allowed size|too large|413/i.test(error.message)
            ? `“${source.name}” supera el tamaño que admite el almacenamiento. Divídelo o comprímelo e intenta de nuevo.`
            : `No se pudo subir “${source.name}”. Intenta de nuevo.`);
          return;
        }
        const failure = await attachCommitmentFile(item.publication_id, item.item_hash, path, source.name);
        if (failure) { setProgress(null); setMessage(failure); return; }
      }
      setProgress(null);
      // Leaving documents means the client has started: the task stays open until it presses Entregar.
      if (item.status === "pending") {
        await reviewCommitment(item.publication_id, item.side, item.item_hash, "pending", "in_progress").catch(() => null);
      }
    });
  }

  function remove(file: CommitmentFile) {
    setMessage(null);
    startTransition(async () => setMessage(await removeCommitmentFile(file.id)));
  }

  return <div className="space-y-2 border-t border-border pt-3">
    {files.length > 0 && <ul className="grid gap-1.5">
      {files.map((file) => <li key={file.id} className="flex min-w-0 items-center gap-2 text-xs">
        <FileText aria-hidden className="size-3.5 shrink-0 text-primary" />
        <a href={`/work/followup-files?file=${file.id}`} className="min-w-0 truncate font-medium text-primary hover:underline">{file.name}</a>
        <span className="shrink-0 text-muted-foreground">{new Date(file.uploaded_at).toLocaleDateString("es-CO", { day: "numeric", month: "short" })}</span>
        {(canRemoveAny || (file.mine && open)) && <button type="button" disabled={pending} onClick={() => remove(file)}
          aria-label={`Eliminar ${file.name}`} className="ml-auto shrink-0 text-muted-foreground hover:text-destructive">
          <X aria-hidden className="size-3.5" />
        </button>}
      </li>)}
    </ul>}
    {uploadable && <>
      <input ref={input} type="file" multiple accept={accept} className="sr-only" tabIndex={-1}
        onChange={(event) => upload(event.target.files)} />
      <Button type="button" variant="outline" size="sm" disabled={pending || files.length >= maxCommitmentFiles} onClick={() => input.current?.click()}>
        <Paperclip aria-hidden /> {pending ? "Subiendo…" : "Adjuntar documentos"}
      </Button>
      <p className="text-xs text-muted-foreground">
        Puedes subir documentos en distintos días. La tarea sigue abierta hasta que pulses <strong className="text-foreground">Entregar</strong>.
      </p>
    </>}
    {progress && <p aria-live="polite" className="text-xs text-muted-foreground">{progress}</p>}
    {message && <p role="alert" className="text-xs text-destructive">{message}</p>}
  </div>;
}
