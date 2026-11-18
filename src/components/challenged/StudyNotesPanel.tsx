import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Pencil, Trash2, Plus, Share2, Star, HeartHandshake } from "lucide-react";
import { Link, useLocation } from "@/lib/router-compat";
import { encodeSharedNote } from "@/lib/shared-note";
import { getCurrentUserIdNumber } from "@/features/shared/current-user";
import { useTranslation } from "react-i18next";
import {
  fetchStudyNotesForArticle,
  createStudyNote,
  updateStudyNote,
  deleteStudyNote,
  saveStudyNoteAsCareTip,
} from "@/features/study-notes/source.wordpress";
import { useToast } from "@/hooks/use-toast";
import { fetchContentAnchor } from "@/features/challenged-content/url-anchor";
import { isContentFavorite, markContentRead, setContentFavorite } from "@/features/challenged-content/content-local-state";
import { useUserCaredOnes } from "@/features/dashboard/use-dashboard-data";

interface Props {
  articleUrl: string;
  /** Title of the lesson/article, shown on the shared-note page. */
  sourceTitle?: string | undefined;
}

export function StudyNotesPanel(props: Props) {
  const { i18n } = useTranslation();
  const isZh = i18n.language?.startsWith("zh");
  if (getCurrentUserIdNumber() == null) {
    return (
      <Card className="p-4 text-sm text-muted-foreground">
        {isZh ? "登录后可以在这里写学习笔记。" : "Sign in to write study notes here."}{" "}
        <Link to="/auth" className="text-primary underline">{isZh ? "登录" : "Sign in"}</Link>
      </Card>
    );
  }
  return <StudyNotesInner {...props} />;
}

function StudyNotesInner({ articleUrl, sourceTitle }: Props) {
  const anchor = useQuery({ queryKey: ["content-url", articleUrl], queryFn: () => fetchContentAnchor(articleUrl) });
  const { i18n } = useTranslation();
  if (anchor.isPending) return <Skeleton className="h-16 w-full" />;
  if (anchor.error || !anchor.data) return <p role="alert" className="text-sm text-destructive">{i18n.language?.startsWith("zh") ? "学习笔记关联无法加载。" : "Study note association could not load."}</p>;
  return <ResolvedStudyNotes key={articleUrl} articleId={anchor.data} sourceTitle={sourceTitle} articleUrl={articleUrl} />;
}

function ResolvedStudyNotes({ articleId, articleUrl, sourceTitle }: Props & { articleId: number }) {
  const location = useLocation();
  const { i18n } = useTranslation();
  const isChinese = i18n.language?.startsWith("zh");
  const qc = useQueryClient();
  const { toast } = useToast();

  const [draftTitle, setDraftTitle] = useState("");
  const [draftContent, setDraftContent] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");

  const notesQuery = useQuery({
    queryKey: ["study-notes", String(articleId)],
    queryFn: () => fetchStudyNotesForArticle(articleId),
  });

  const [favorite, setFavorite] = useState(false);
  useEffect(() => { markContentRead(articleUrl); setFavorite(isContentFavorite(articleUrl)); }, [articleUrl]);
  const caredOnes = useUserCaredOnes();
  const [tipNoteId, setTipNoteId] = useState<string | null>(null);
  const tipMut = useMutation({
    mutationFn: (v: { caredOneId: string; title: string; content: string }) =>
      saveStudyNoteAsCareTip({ article_id: articleId, cared_one_id: v.caredOneId, title: v.title, content: v.content }),
    onSuccess: () => {
      setTipNoteId(null);
      qc.invalidateQueries({ queryKey: ["careTips"] });
      toast({ title: isChinese ? "已存为护理贴士" : "Saved as care tip" });
    },
    onError: () => toast({ title: isChinese ? "保存失败" : "Save failed", variant: "destructive" }),
  });

  const createMut = useMutation({
    mutationFn: () => createStudyNote({ article_id: articleId, title: draftTitle, content: draftContent }),
    onSuccess: () => {
      setDraftTitle(""); setDraftContent("");
      qc.invalidateQueries({ queryKey: ["study-notes", String(articleId)] });
      toast({ title: isChinese ? "笔记已保存" : "Note saved" });
    },
    onError: () => toast({ title: isChinese ? "保存失败" : "Save failed", variant: "destructive" }),
  });

  const updateMut = useMutation({
    mutationFn: ({ id }: { id: string }) => updateStudyNote(id, { title: editTitle, content: editContent }),
    onSuccess: () => {
      setEditingId(null);
      qc.invalidateQueries({ queryKey: ["study-notes", String(articleId)] });
      toast({ title: isChinese ? "已更新" : "Updated" });
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteStudyNote(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["study-notes", String(articleId)] });
      toast({ title: isChinese ? "笔记已删除" : "Note deleted" });
    },
  });

  return (
    <section className="space-y-4">
      <Button size="sm" variant="outline" onClick={() => { setContentFavorite(articleUrl, !favorite); setFavorite(!favorite); }}>
        <Star className={favorite ? "h-4 w-4 mr-2 fill-current" : "h-4 w-4 mr-2"} />
        {favorite ? (isChinese ? "已收藏" : "Saved") : (isChinese ? "收藏" : "Save")}
      </Button>

      <Card className="p-4 space-y-3">
        <h3 className="text-base font-semibold flex items-center gap-2">
          <Plus className="h-4 w-4" /> {isChinese ? "添加笔记" : "Add a note"}
        </h3>
        <Input
          placeholder={isChinese ? "标题" : "Title"}
          value={draftTitle}
          onChange={(e) => setDraftTitle(e.target.value)}
        />
        <Textarea
          placeholder={isChinese ? "你的想法..." : "Your thoughts…"}
          value={draftContent}
          onChange={(e) => setDraftContent(e.target.value)}
          rows={3}
        />
        <Button
          size="sm"
          onClick={() => createMut.mutate()}
          disabled={!draftTitle.trim() || !draftContent.trim() || createMut.isPending}
        >
          {createMut.isPending ? (isChinese ? "保存中…" : "Saving…") : isChinese ? "保存笔记" : "Save note"}
        </Button>
      </Card>

      <div className="space-y-3">
        <h3 className="text-base font-semibold">{isChinese ? "我的笔记" : "My notes"}</h3>
        {notesQuery.isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : notesQuery.data && notesQuery.data.length > 0 ? (
          notesQuery.data.map((n) => (
            <Card key={n.id} className="p-4">
              {editingId === n.id ? (
                <div className="space-y-2">
                  <Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
                  <Textarea value={editContent} onChange={(e) => setEditContent(e.target.value)} rows={3} />
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => updateMut.mutate({ id: n.id })} disabled={updateMut.isPending}>
                      {isChinese ? "保存" : "Save"}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setEditingId(null)}>
                      {isChinese ? "取消" : "Cancel"}
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <h4 className="font-medium">{n.title}</h4>
                    <div className="flex gap-1">
                      <Button size="icon" variant="ghost" aria-label={isChinese ? "分享笔记" : "Share note"} onClick={async () => {
                        const url = encodeSharedNote({ t: n.title, c: n.content, s: sourceTitle, p: articleUrl });
                        try { await navigator.clipboard.writeText(url); } catch { /* clipboard blocked */ }
                        toast({ title: isChinese ? "分享链接已复制" : "Share link copied", description: url.slice(0, 80) + "…" });
                      }}>
                        <Share2 className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="icon" variant="ghost" aria-label={isChinese ? "编辑笔记" : "Edit note"} onClick={() => {
                        setEditingId(n.id); setEditTitle(n.title); setEditContent(n.content);
                      }}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="icon" variant="ghost" aria-label={isChinese ? "删除笔记" : "Delete note"} onClick={() => deleteMut.mutate(n.id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground whitespace-pre-wrap">{n.content}</p>
                  {tipNoteId === n.id ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {(caredOnes.data ?? []).map((c: any) => (
                        <Button key={c.cared_one.id} size="sm" variant="outline" disabled={tipMut.isPending}
                          onClick={() => tipMut.mutate({ caredOneId: c.cared_one.id, title: n.title, content: n.content })}>
                          {c.cared_one.full_name}
                        </Button>
                      ))}
                      <Button size="sm" variant="ghost" onClick={() => setTipNoteId(null)}>{isChinese ? "取消" : "Cancel"}</Button>
                    </div>
                  ) : (
                    <Button size="sm" variant="ghost" className="mt-2" onClick={() => setTipNoteId(n.id)}>
                      <HeartHandshake className="h-3.5 w-3.5 mr-2" />
                      {isChinese ? "存为被照护者的护理贴士" : "Save as a care tip"}
                    </Button>
                  )}
                </>
              )}
            </Card>
          ))
        ) : (
          <p className="text-sm text-muted-foreground text-center py-4">
            {isChinese ? "还没有笔记" : "No notes yet"}
          </p>
        )}
      </div>
    </section>
  );
}
