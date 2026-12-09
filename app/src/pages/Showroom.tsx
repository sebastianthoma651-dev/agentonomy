import { useCallback, useEffect, useState } from "react";
import { FolderSimpleIcon, PencilSimpleIcon, StorefrontIcon } from "@phosphor-icons/react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
  EmptyState,
  Field,
  Modal,
  Spinner,
  Textarea,
} from "@/components/ui";
import { PageHeader } from "@/components/PageHeader";
import { Stars } from "@/components/Stars";
import { api } from "@/lib/api";
import { rel, shortText } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/toast";
import type { ShowroomProject } from "@/lib/types";

const STATUS: Record<string, { label: string; className: string }> = {
  shipped: { label: "Shipped", className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" },
  improving: { label: "Improving", className: "bg-amber-500/15 text-amber-700 dark:text-amber-400" },
  dropped: { label: "Dropped", className: "bg-destructive/10 text-destructive" },
  unrated: { label: "Not rated", className: "bg-muted text-muted-foreground" },
};

const STATUS_CHOICES = [
  { id: "shipped", label: "Shipped" },
  { id: "improving", label: "Improving" },
  { id: "dropped", label: "Dropped" },
];

export function Showroom() {
  const [projects, setProjects] = useState<ShowroomProject[]>([]);
  const [vaultDir, setVaultDir] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState<ShowroomProject | null>(null);
  const [rating, setRating] = useState(0);
  const [status, setStatus] = useState("shipped");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.showroom();
      setProjects(res.projects);
      setVaultDir(res.vaultDir);
    } catch {
      /* keep the old list */
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 6000);
    return () => window.clearInterval(timer);
  }, [load]);

  function openReview(project: ShowroomProject, stars?: number) {
    setEditing(project);
    setRating(stars ?? project.rating ?? 0);
    setStatus(project.status === "unrated" ? "shipped" : project.status);
    setNote(project.note || "");
  }

  async function saveReview() {
    if (!editing || saving) return;
    if (rating < 1) {
      toast("Pick a rating from 1 to 10.", "error");
      return;
    }
    setSaving(true);
    try {
      await api.rateProject(editing.slug, { rating, status, note: note.trim() });
      toast(`Saved ${rating}/10 for ${editing.name}.`, "success");
      setEditing(null);
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Save failed.", "error");
    } finally {
      setSaving(false);
    }
  }

  const rated = projects.filter((p) => p.rating !== null);
  const average = rated.length ? rated.reduce((n, p) => n + (p.rating || 0), 0) / rated.length : null;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Showroom"
        description="Every project the agents published. Rate each one from 1 to 10 and write what should happen next."
        actions={
          <Badge variant="outline" className="h-6 gap-1.5 px-2">
            <StorefrontIcon size={12} />
            {projects.length} project{projects.length === 1 ? "" : "s"}
            {average !== null ? ` · avg ${average.toFixed(1)}/10` : ""}
          </Badge>
        }
      />

      <div className="flex items-center gap-2 border border-foreground/10 bg-muted/30 px-3 py-2 text-[11px] text-muted-foreground">
        <FolderSimpleIcon size={14} className="shrink-0" />
        <span className="break-all font-mono text-[10px]">{vaultDir || "No vault folder set."}</span>
      </div>

      {projects.length === 0 ? (
        <Card>
          <EmptyState
            icon={StorefrontIcon}
            title={loaded ? "The showroom is empty" : "Loading the showroom"}
            description="When an agent finishes something usable, it publishes the project here with a README and a rating."
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {projects.map((project) => {
            const badge = STATUS[project.status] || STATUS.unrated;
            return (
              <Card key={project.slug} className="min-w-0">
                <CardHeader>
                  <div className="min-w-0">
                    <CardTitle className="truncate text-[13px]">{project.name}</CardTitle>
                    <div className="text-[10px] text-muted-foreground">
                      {project.files} file{project.files === 1 ? "" : "s"} · updated {rel(project.updatedAt)}
                    </div>
                  </div>
                  <span className={cn("inline-flex h-5 shrink-0 items-center px-1.5 text-[10px] font-medium", badge.className)}>
                    {badge.label}
                  </span>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col gap-2.5">
                  <Stars rating={project.rating} onRate={(value) => openReview(project, value)} />
                  {project.note ? (
                    <p className="text-xs leading-relaxed">{project.note}</p>
                  ) : (
                    <p className="text-xs text-muted-foreground">No verdict yet. Click a star to review it.</p>
                  )}
                  {project.readme ? (
                    <p className="line-clamp-4 border-t border-foreground/10 pt-2 font-mono text-[10px] leading-relaxed text-muted-foreground">
                      {shortText(project.readme.replace(/^#+\s*/gm, ""), 320)}
                    </p>
                  ) : null}
                </CardContent>
                <CardFooter className="justify-between text-[10px] text-muted-foreground">
                  <span className="truncate font-mono" title={project.path}>
                    {project.slug}
                  </span>
                  <Button variant="outline" size="xs" onClick={() => openReview(project)}>
                    <PencilSimpleIcon size={12} />
                    {project.rating !== null ? "Edit review" : "Review"}
                  </Button>
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing ? `Review ${editing.name}` : "Review"}
        description="Your rating and note are saved with the project."
      >
        <div className="flex flex-col gap-4">
          <Field label="Rating">
            <Stars rating={rating} onRate={setRating} />
          </Field>
          <Field label="What happens next?">
            <div className="grid grid-cols-3 gap-1.5">
              {STATUS_CHOICES.map((choice) => (
                <button
                  key={choice.id}
                  type="button"
                  onClick={() => setStatus(choice.id)}
                  className={cn(
                    "border px-2 py-1.5 text-[11px] transition-colors",
                    status === choice.id
                      ? "border-foreground/30 bg-muted text-foreground"
                      : "border-foreground/10 text-muted-foreground hover:bg-muted/60",
                  )}
                >
                  {choice.label}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Note" htmlFor="review-note" hint="For example: it does not work, fix it. Or: good, make it better.">
            <Textarea
              id="review-note"
              rows={4}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="What works, what is broken, what comes next."
            />
          </Field>
          <div className="flex justify-end gap-2 border-t border-foreground/10 pt-3">
            <Button type="button" variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button type="button" onClick={saveReview} disabled={saving || rating < 1}>
              {saving ? <Spinner /> : null}
              Save review
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
