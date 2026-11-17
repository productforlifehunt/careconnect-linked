import { useState, useEffect, useRef } from "react";
import { useLocation, useSearchParams } from "@/lib/router-compat";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Send, Search, Phone, Video, MoreVertical, Loader2, Plus, X, Tag } from "lucide-react";
import { MessageAttachment } from "@/components/messages/MessageAttachment";
import { MessageBubble } from "@/components/messages/MessageBubble";
import { QuoteDialog } from "@/components/messages/QuoteDialog";
import { encodeQuote, type QuoteData } from "@/lib/quote-protocol";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useConversations, useDirectMessages, useSendMessage, useSearchProfiles, useStartConversation, useMarkMessagesRead, useMyProfile } from "@/hooks/use-care-data";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { formatDate, formatTime, formatDateTime } from "@/lib/locale";

export default function Messages({ embedded = false, readFilter = "all" }: { embedded?: boolean | undefined; readFilter?: "all" | "unread" | "read" | undefined } = {}) {
  const Heading = (embedded ? "h2" : "h1") as "h1" | "h2";
  const { t, i18n } = useTranslation();
  const isCN = i18n.language?.startsWith("zh");
  const Z = (cn: string, en: string) => (isCN ? cn : en);
  const { toast } = useToast();
  const { data: profile } = useMyProfile();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const qc = useQueryClient();
  const { data: conversations, isLoading: convosLoading } = useConversations();
  const sendMessage = useSendMessage();
  const startConversation = useStartConversation();
  const markRead = useMarkMessagesRead();

  const [selectedConvoId, setSelectedConvoId] = useState<string | null>(null);
  const [selectedOtherUser, setSelectedOtherUser] = useState<any>(null);
  const [newMessage, setNewMessage] = useState("");
  const [pendingAttachment, setPendingAttachment] = useState<{ url: string; type: "image" | "file"; name?: string | undefined; mediaId?: number | undefined } | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [newConvoOpen, setNewConvoOpen] = useState(false);
  const [newConvoSearch, setNewConvoSearch] = useState("");
  const [quoteDialogOpen, setQuoteDialogOpen] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesBoxRef = useRef<HTMLDivElement>(null);
  const navHandledRef = useRef(false);
  // Once the reader taps back to the list we must never yank them into a chat
  // again — the auto-open is a first-load convenience for wide screens only.
  const closedByUserRef = useRef(false);
  const conversationParam = searchParams.get("conversation");
  const previousConversationParam = useRef(conversationParam);
  useEffect(() => {
    if (conversationParam) {
      const conversation = conversations?.find((c: any) => String(c.id) === conversationParam);
      if (conversation) {
        setSelectedConvoId(conversation.id);
        setSelectedOtherUser(getOtherUser(conversation));
      }
    } else if (previousConversationParam.current) {
      closedByUserRef.current = true;
      setSelectedConvoId(null);
      setSelectedOtherUser(null);
    }
    previousConversationParam.current = conversationParam;
  }, [conversationParam, conversations, profile?.id]);
  const openConversation = (id: string, person: any) => {
    closedByUserRef.current = true;
    setSelectedConvoId(id);
    setSelectedOtherUser(person);
    const next = new URLSearchParams(searchParams);
    next.set("conversation", String(id));
    setSearchParams(next);
  };
  const { data: newConvoResults } = useSearchProfiles(newConvoSearch);
  const [handledNavState, setHandledNavState] = useState(false);


  // Conversation rows from the WP adapter are flat: participant_1_id / participant_2_id / other_user_id (already prefixed wp-).
  // The adapter resolves other_user_name/avatar in one batched users request; the
  // branches below only cover rows that have no resolvable counterpart (e.g. a
  // group chat, or a legacy conversation whose second member link is missing) —
  // those must never render as "User undefined".
  const getOtherUser = (convo: any) => {
    if (!convo) return null;
    const rawOther =
      convo.other_user_id ||
      (convo.participant_1_id && convo.participant_2_id
        ? profile?.id && String(convo.participant_1_id) === String(profile.id).replace(/^wp-/, "")
          ? `wp-${convo.participant_2_id}`
          : `wp-${convo.participant_1_id}`
        : null);
    const numeric = rawOther ? String(rawOther).replace(/^wp-/, "") : "";
    const fallback = convo.chat_name && !String(convo.chat_name).startsWith("__group:")
      ? String(convo.chat_name)
      : numeric
      ? isCN ? `用户 ${numeric}` : `User ${numeric}`
      : isCN ? "对话" : "Conversation";
    return {
      id: rawOther || null,
      full_name: convo.other_user_name || fallback,
      avatar_url: convo.other_user_avatar || null,
    };
  };

  // Conversation previews are polled by useConversations. Only refresh the
  // open message thread here so the list isn't fetched twice every 30 seconds.
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      qc.invalidateQueries({ queryKey: ["messages"] });
    };
    const interval = setInterval(tick, 30000);
    return () => clearInterval(interval);
  }, [qc]);

  const [quotePrefill, setQuotePrefill] = useState<{ serviceType?: string | undefined; jobId?: string | number | undefined } | null>(null);

  useEffect(() => {
    const navState = location.state as any;
    if (navState?.conversationId && !navHandledRef.current && conversations) {
      const conversation = conversations.find((c: any) => String(c.id) === String(navState.conversationId));
      if (!conversation) return;
      navHandledRef.current = true;
      openConversation(conversation.id, getOtherUser(conversation));
      return;
    }
    if (navState?.targetUserId && !navHandledRef.current) {
      navHandledRef.current = true;
      setHandledNavState(true);
      const targetUser = {
        id: navState.targetUserId,
        full_name: navState.targetUserName,
        avatar_url: navState.targetUserAvatar,
      };
      startConversation.mutate(navState.targetUserId, {
        onSuccess: (convoId: string) => {
          openConversation(convoId, targetUser);
          qc.invalidateQueries({ queryKey: ["conversations"] });
          if (navState.openQuote) {
            if (navState.quotePrefill) setQuotePrefill(navState.quotePrefill);
            setQuoteDialogOpen(true);
          }
        },
      });
    }
  }, [location.state, conversations]);

  // On phones the list IS the screen: never auto-open a chat, otherwise the
  // user lands inside a conversation they never picked and back feels broken.
  useEffect(() => {
    const navState = location.state as any;
    const isWide = typeof window !== "undefined" && window.matchMedia("(min-width: 768px)").matches;
    if (!isWide || closedByUserRef.current) return;
    if (conversations && conversations.length > 0 && !selectedConvoId && !navState?.targetUserId) {
      const first = conversations[0];
      setSelectedConvoId(first.id);
      setSelectedOtherUser(getOtherUser(first));
    }
  }, [conversations, selectedConvoId, profile?.id]);


  const otherUserId = selectedOtherUser?.id || null;
  // Messages are fetched by conversationId, not by otherUserId.
  const { data: messages, isLoading: msgsLoading } = useDirectMessages(selectedConvoId);

  // Mark only after the selected conversation's actual messages have loaded.
  useEffect(() => {
    if (!selectedConvoId || !messages || msgsLoading) return;
    const conversation = conversations?.find((c: any) => String(c.id) === String(selectedConvoId));
    if (Number(conversation?.unread_count) > 0 && !markRead.isPending) markRead.mutate(selectedConvoId);
  }, [selectedConvoId, messages, msgsLoading, conversations]);

  // Backwards-compat: keep a no-op reference to silence linter on unused.
  void otherUserId;

  useEffect(() => {
    // Scroll only the message list — scrollIntoView would scroll the whole page
    // and push the app header off screen.
    const box = messagesBoxRef.current;
    if (box) box.scrollTo({ top: box.scrollHeight, behavior: "smooth" });
  }, [messages]);

  // Drag a photo straight onto the conversation — same upload path as the clip.
  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    try {
      const { uploadWPMedia } = await import("@/lib/wp-media");
      const media = await uploadWPMedia(file);
      setPendingAttachment({ url: media.url, type: media.isImage ? "image" : "file", name: media.name || file.name, mediaId: media.id });
    } catch {
      toast({
        title: Z("没能添加这个文件", "Couldn't add that file"),
        description: Z("请再试一次，或选择小一点的照片。", "Please try again, or pick a smaller photo."),
        variant: "destructive",
      });
    }
  };

  const handleSend = () => {
    // Only the conversation is required: recipients are resolved from the
    // conversation's member relation, so group chats and conversations with an
    // unresolved counterpart can still be replied to.
    if ((!newMessage.trim() && !pendingAttachment) || !selectedConvoId) return;
    // Photos are saved in the chat message Image (Media) column; other files
    // still travel as a URL line in the body.
    const isPhoto = pendingAttachment?.type === "image" && !!pendingAttachment.mediaId;
    const body = [newMessage.trim(), isPhoto ? "" : pendingAttachment?.url].filter(Boolean).join("\n");
    sendMessage.mutate({
      conversationId: selectedConvoId,
      content: body,
      receiverUserId: selectedOtherUser?.id || undefined,
      imageMediaId: isPhoto ? pendingAttachment!.mediaId : undefined,
    });
    setNewMessage("");
    setPendingAttachment(null);

  };

  const handleSendQuote = async (quote: QuoteData) => {
    if (!selectedConvoId) return;
    const encoded = encodeQuote(quote);
    await sendMessage.mutateAsync({
      conversationId: selectedConvoId,
      content: encoded,
      receiverUserId: selectedOtherUser?.id || undefined,
    });
    qc.invalidateQueries({ queryKey: ["messages"] });
    qc.invalidateQueries({ queryKey: ["conversations"] });
    setQuoteDialogOpen(false);
    toast({ title: Z("报价已发送", "Quote sent"), description: `${isCN ? "¥" : "$"}${quote.amount} ${quote.mode === "hourly" ? Z("（按小时）", "(hourly)") : Z("（一口价）", "(flat)")} ${Z("已发送", "sent")}.` });
  };

  const handleStartConversation = (person: any) => {
    startConversation.mutate(person.id, {
      onSuccess: (convoId: string) => {
        openConversation(convoId, person);
        setNewConvoOpen(false);
        setNewConvoSearch("");
      },
      onError: (err: any) => toast({ title: Z("操作失败", "Failed"), description: err.message, variant: "destructive" }),
    });
  };

  const filteredConvos = (conversations || []).filter((c: any) => {
    if (readFilter === "unread" && !(c.unread_count > 0)) return false;
    if (readFilter === "read" && c.unread_count > 0) return false;
    if (!searchQuery.trim()) return true;
    const other = getOtherUser(c);
    return (other?.full_name || "").toLowerCase().includes(searchQuery.toLowerCase());
  });

  const ConvoSkeleton = () => (
    <div className="space-y-0">
      {[1, 2, 3, 4, 5].map(i => (
        <div key={i} className="p-4 border-b flex items-center gap-3">
          <Skeleton className="w-10 h-10 rounded-full shrink-0" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-3 w-40" />
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div
      className={`flex w-full min-w-0 max-w-full ${
        embedded
          ? "h-[calc(100dvh-19rem)] min-h-[24rem] md:h-[calc(100dvh-20rem)]"
          : "h-[calc(100dvh-8rem)] md:h-[calc(100dvh-4rem)]"
      }`}
    >
      {/* Conversation List */}
      <div
        className={`flex w-full min-w-0 shrink-0 flex-col border-r bg-card md:w-80 ${selectedConvoId ? "hidden md:flex" : "flex"}`}
      >
        <div className="p-4 border-b">
          <div className="flex items-center justify-between mb-3">
            <Heading className="text-lg font-bold text-foreground">{t("messages.messages")}</Heading>
            <Button variant="ghost" size="icon" className="min-h-11 min-w-11" onClick={() => setNewConvoOpen(true)} title={t("messages.newConversation")} aria-label={t("messages.newConversation")}>
              <Plus className="h-4 w-4" />
            </Button>
          </div>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder={t("messages.searchConversations")} value={searchQuery} onChange={e => setSearchQuery(e.target.value)} className="pl-9" />
          </div>
        </div>
        <div className="flex-1 overflow-auto">
          {convosLoading ? (
            <ConvoSkeleton />
          ) : filteredConvos.length > 0 ? (
            filteredConvos.map((c) => {
              const other = getOtherUser(c);
              const isSelected = selectedConvoId === c.id;
              return (
                <div
                  key={c.id}
                  className={`p-4 cursor-pointer border-b transition-colors ${isSelected ? "bg-accent" : "hover:bg-muted/50"}`}
                  onClick={() => {
                    openConversation(c.id, other);
                  }}
                >
                  <div className="flex items-center gap-3">
                    <div className="relative shrink-0">
                      {other?.avatar_url ? (
                        <img
                          src={other.avatar_url}
                          alt=""
                          className="w-10 h-10 rounded-full object-cover"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
                          <span className="text-primary text-sm font-medium">
                            {(other?.full_name || "?").charAt(0)}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex min-w-0 items-center justify-between gap-2">
                        <span
                          className={`min-w-0 truncate font-medium text-sm ${c.unread_count > 0 ? "text-foreground font-semibold" : "text-foreground"}`}
                        >
                          {other?.full_name || t("common.unknown")}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {c.last_message_at
                            ? formatDate(c.last_message_at, i18n.language, {
                                month: "short",
                                day: "numeric",
                              })
                            : ""}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs text-muted-foreground truncate">
                          {c.last_message
                            ? (c.last_message.sender_id === profile?.id
                                ? `${t("common.you")}: `
                                : "") +
                              (c.last_message.message_content || "").substring(
                                0,
                                50,
                              )
                            : t("messages.noMessages")}
                        </p>
                        {c.unread_count > 0 && (
                          <span className="shrink-0 w-5 h-5 rounded-full bg-coral text-coral-foreground text-xs flex items-center justify-center font-semibold">
                            {c.unread_count > 9 ? "9+" : c.unread_count}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="text-center py-8 px-4">
              <p className="text-sm text-muted-foreground mb-3">{t("messages.noConversations")}</p>
              <Button size="sm" variant="coral" onClick={() => setNewConvoOpen(true)}>
                <Plus className="h-3.5 w-3.5 mr-1" /> {t("messages.startConversation")}
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Chat Area */}
      {selectedOtherUser ? (
        <div className={`flex-1 min-w-0 flex flex-col ${selectedConvoId ? "flex" : "hidden md:flex"}`}>
          <div className="p-3 sm:p-4 border-b flex items-center justify-between bg-card">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <div className="relative">
                {selectedOtherUser.avatar_url ? (
                  <img src={selectedOtherUser.avatar_url} alt="" className="w-10 h-10 rounded-full object-cover" />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
                    <span className="text-primary text-sm font-medium">{(selectedOtherUser.full_name || "?").charAt(0)}</span>
                  </div>
                )}
              </div>
              <div className="min-w-0">
                <p className="truncate font-medium text-foreground">
                  {selectedOtherUser.full_name}
                </p>
              </div>
            </div>
            <div className="flex gap-1">
              <Button variant="ghost" size="icon" className="min-h-11 min-w-11" aria-label={Z("语音通话", "Voice call")}><Phone className="h-4 w-4" /></Button>
              <Button variant="ghost" size="icon" className="min-h-11 min-w-11" aria-label={Z("视频通话", "Video call")}><Video className="h-4 w-4" /></Button>
              <Button variant="ghost" size="icon" className="min-h-11 min-w-11" aria-label={Z("更多对话操作", "More conversation actions")}><MoreVertical className="h-4 w-4" /></Button>
            </div>
          </div>

          <div
            ref={messagesBoxRef}
            className={`min-w-0 flex-1 overflow-auto p-4 space-y-3 bg-muted/20 ${dragOver ? "ring-2 ring-primary/50 ring-inset" : ""}`}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
          >
            {msgsLoading ? (
              <div className="space-y-3">
                {[1, 2, 3].map(i => (
                  <div key={i} className={`flex ${i % 2 === 0 ? "justify-end" : "justify-start"}`}>
                    <Skeleton className={`h-12 rounded-2xl ${i % 2 === 0 ? "w-48" : "w-56"}`} />
                  </div>
                ))}
              </div>
            ) : (messages || []).length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-center">
                <p className="text-muted-foreground text-sm">{t("messages.noMessages")}</p>
                <p className="text-xs text-muted-foreground mt-1">{t("messages.startConversationBelow")}</p>
              </div>
            ) : (messages || []).map((m: any) => (
              <MessageBubble
                key={m.id}
                message={m}
                isMe={m.sender_id === profile?.id}
                conversationId={selectedConvoId || undefined}
                otherUserId={selectedOtherUser?.id}
              />
            ))}
            <div ref={messagesEndRef} />
          </div>

          <div className="p-4 border-t bg-card">
            {pendingAttachment && (
              <div className="flex items-center gap-2 mb-2 p-2 rounded-lg bg-muted/50 text-sm">
                {pendingAttachment.type === "image" ? (
                  <img src={pendingAttachment.url} alt="" className="h-10 w-10 rounded-sm object-cover shrink-0" />
                ) : null}
                <span className="text-muted-foreground truncate flex-1">
                  {pendingAttachment.name || Z("已选择文件", "File selected")}
                </span>
                <Button variant="ghost" size="icon" className="min-h-11 min-w-11 shrink-0" aria-label={Z("移除附件", "Remove attachment")} onClick={() => setPendingAttachment(null)}>
                  <X className="h-3 w-3" />
                </Button>
              </div>
            )}
            <div className="flex gap-2">
              <MessageAttachment onAttach={(url, type, name, mediaId) => setPendingAttachment({ url, type, name, mediaId })} disabled={sendMessage.isPending} />

              <Button
                variant="ghost"
                size="icon"
                className="min-h-11 min-w-11"
                title={Z("发送报价", "Send a price quote")}
                aria-label={Z("发送报价", "Send a price quote")}
                onClick={() => setQuoteDialogOpen(true)}
                disabled={!selectedConvoId}
              >
                <Tag className="h-4 w-4" />
              </Button>
              <Input
                placeholder={t("messages.typeMessage")}
                value={newMessage}
                onChange={e => setNewMessage(e.target.value)}
                onKeyDown={e => e.key === "Enter" && handleSend()}
                className="min-w-0 flex-1"
              />
              <Button variant="coral" size="icon" className="min-h-11 min-w-11" aria-label={Z("发送消息", "Send message")} onClick={handleSend} disabled={(!newMessage.trim() && !pendingAttachment) || sendMessage.isPending}>
                <Send className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 hidden md:flex flex-col items-center justify-center text-muted-foreground gap-3">
          <p>{t("messages.selectConversation")}</p>
          <Button size="sm" variant="coral" onClick={() => setNewConvoOpen(true)}>
            <Plus className="h-3.5 w-3.5 mr-1" /> {t("messages.newMessage")}
          </Button>
        </div>
      )}

      {/* New Conversation Dialog */}
      <Dialog open={newConvoOpen} onOpenChange={(o) => { setNewConvoOpen(o); if (!o) setNewConvoSearch(""); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t("messages.newMessage")}</DialogTitle></DialogHeader>
          <div className="space-y-3 mt-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input value={newConvoSearch} onChange={e => setNewConvoSearch(e.target.value)} placeholder={t("messages.searchByNameEmail")} className="pl-9" autoFocus />
            </div>
            {newConvoSearch.length >= 2 && (
              <div className="border rounded-lg max-h-64 overflow-y-auto">
                {(newConvoResults || []).length > 0 ? (newConvoResults || []).filter((p: any) => p.id !== profile?.id).map((p: any) => (
                  <button key={p.id} className="w-full flex items-center gap-3 p-3 hover:bg-accent text-left border-b last:border-b-0 transition-colors"
                    onClick={() => handleStartConversation(p)} disabled={startConversation.isPending}>
                    <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                      {p.avatar_url ? <img src={p.avatar_url} alt="" className="w-9 h-9 rounded-full object-cover" /> : <span className="text-primary text-xs font-medium">{(p.full_name || "?")[0]}</span>}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground">{p.full_name || ""}</p>
                      <p className="text-xs text-muted-foreground">{p.email || p.user_name || ""}</p>
                    </div>
                    {startConversation.isPending && <Loader2 className="h-4 w-4 animate-spin ml-auto" />}
                  </button>
                )) : (
                  <p className="p-3 text-sm text-muted-foreground text-center">{t("common.noResults")}</p>
                )}
              </div>
            )}
            {newConvoSearch.length < 2 && (
              <p className="text-xs text-muted-foreground text-center py-4">{t("common.minCharsToSearch")}</p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Quote dialog: send a price quote in the active conversation */}
      <QuoteDialog
        open={quoteDialogOpen}
        onOpenChange={(o) => { setQuoteDialogOpen(o); if (!o) setQuotePrefill(null); }}
        vendorUserId={profile?.id || ""}
        defaultServiceType={quotePrefill?.serviceType}
        jobId={quotePrefill?.jobId}
        onSend={handleSendQuote}
        submitting={sendMessage.isPending}
      />
    </div>
  );
}
