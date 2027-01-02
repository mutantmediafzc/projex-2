"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { EmojiStyle, type EmojiClickData } from "emoji-picker-react";
import GifPicker from "./GifPicker";
import {
  Avatar,
  ICONS,
  Icon,
  QUICK_REACTIONS,
  Ticks,
  dayKey,
  dayLabel,
  formatBytes,
  messageSummary,
  type Attachment,
  type Conversation,
  type Member,
  type Message,
  type Person,
  type Reaction,
} from "./chatUtils";

const EmojiPicker = dynamic(() => import("emoji-picker-react"), { ssr: false, loading: () => <div className="h-[320px]" /> });

export type OutgoingMessage = { body: string; files?: File[]; gifUrl?: string; replyTo?: string | null; voice?: { blob: Blob; duration: number } };

const URL_PATTERN = /(https?:\/\/[^\s]+)/g;

function linkify(text: string) {
  return text.split(URL_PATTERN).map((part, index) =>
    URL_PATTERN.test(part) ? (
      <a key={index} href={part} target="_blank" rel="noopener noreferrer" className="break-all text-sky-700 underline" onClick={(event) => event.stopPropagation()}>
        {part}
      </a>
    ) : (
      part
    ),
  );
}

function formatDuration(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function AttachmentView({ attachment, url, onOpenImage }: { attachment: Attachment; url: string | undefined; onOpenImage: (url: string) => void }) {
  if (attachment.kind === "image") {
    return url ? (
      <button type="button" onClick={() => onOpenImage(url)} className="block overflow-hidden rounded-md">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={attachment.name} className="max-h-64 w-full max-w-[240px] object-cover" />
      </button>
    ) : (
      <div className="flex h-40 w-[240px] items-center justify-center rounded-md bg-black/5 text-xs text-slate-500">Loading photo…</div>
    );
  }
  if (attachment.kind === "video") {
    return url ? <video src={url} controls preload="metadata" className="max-h-64 w-full max-w-[240px] rounded-md bg-black" /> : <div className="h-40 w-[240px] rounded-md bg-black/10" />;
  }
  if (attachment.kind === "audio") {
    return (
      <div className="flex items-center gap-2 py-1">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-olive text-white">
          <Icon d={ICONS.mic} className="h-4 w-4" />
        </span>
        {url ? <audio src={url} controls preload="metadata" className="h-8 w-[200px]" /> : <span className="text-xs text-slate-500">Loading…</span>}
        {attachment.duration ? <span className="text-[11px] text-slate-500">{formatDuration(attachment.duration)}</span> : null}
      </div>
    );
  }
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" download={attachment.name} className="flex w-[240px] items-center gap-2.5 rounded-md bg-black/5 px-2.5 py-2 hover:bg-black/10">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-white text-brand-olive">
        <Icon d={ICONS.file} className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-slate-900">{attachment.name}</span>
        <span className="block text-[11px] text-slate-500">
          {formatBytes(attachment.size)} · {attachment.name.split(".").pop()?.toUpperCase()}
        </span>
      </span>
      <Icon d={ICONS.download} className="h-4 w-4 text-slate-500" />
    </a>
  );
}

function MenuButton({ icon, label, onClick, danger }: { icon: string[]; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-slate-50 ${danger ? "text-rose-600" : "text-slate-800"}`}>
      <Icon d={icon} className="h-4 w-4" />
      {label}
    </button>
  );
}

export default function ChatThread({
  conversation,
  me,
  people,
  members,
  messages,
  reactions,
  title,
  avatar,
  subtitle,
  urlFor,
  onBack,
  onOpenInfo,
  onSend,
  onEdit,
  onDelete,
  onReact,
  onTyping,
}: {
  conversation: Conversation;
  me: string;
  people: Record<string, Person>;
  members: Member[];
  messages: Message[] | undefined;
  reactions: Record<string, Reaction[]>;
  title: string;
  avatar: string | null;
  subtitle: ReactNode;
  urlFor: (path: string) => string | undefined;
  onBack: () => void;
  onOpenInfo: () => void;
  onSend: (message: OutgoingMessage) => void;
  onEdit: (id: string, body: string) => void;
  onDelete: (id: string) => void;
  onReact: (id: string, emoji: string | null) => void;
  onTyping: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const [panel, setPanel] = useState<"none" | "emoji" | "gif" | "attach">("none");
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [reactFor, setReactFor] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [recording, setRecording] = useState<{ started: number; elapsed: number } | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const cancelRecordingRef = useRef(false);
  const durationRef = useRef(0);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const others = members.filter((member) => member.user_id !== me);
  const byId = useMemo(() => new Map((messages ?? []).map((message) => [message.id, message])), [messages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages?.length]);

  useEffect(() => {
    inputRef.current?.focus();
  }, [conversation.id, replyTo, editing]);

  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => setRecording((current) => (current ? { ...current, elapsed: (Date.now() - current.started) / 1000 } : current)), 250);
    return () => window.clearInterval(timer);
  }, [recording]);

  // Read by everyone else once each of them has read up to it.
  const readThrough = useMemo(() => (others.length ? others.map((member) => member.last_read_at).sort()[0] : null), [others]);

  function resizeInput() {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 120)}px`;
  }

  function submit() {
    const text = draft.trim();
    if (editing) {
      if (text && text !== editing.body) onEdit(editing.id, text);
      setEditing(null);
      setDraft("");
      requestAnimationFrame(resizeInput);
      return;
    }
    if (!text) return;
    onSend({ body: text, replyTo: replyTo?.id ?? null });
    setDraft("");
    setReplyTo(null);
    setPanel("none");
    requestAnimationFrame(resizeInput);
  }

  function sendFiles(files: File[]) {
    if (!files.length) return;
    onSend({ body: draft.trim(), files, replyTo: replyTo?.id ?? null });
    setDraft("");
    setReplyTo(null);
    setPanel("none");
  }

  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      cancelRecordingRef.current = false;
      recorder.ondataavailable = (event) => event.data.size && chunksRef.current.push(event.data);
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        if (!cancelRecordingRef.current && chunksRef.current.length) {
          const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
          onSend({ body: "", voice: { blob, duration: durationRef.current }, replyTo: replyTo?.id ?? null });
          setReplyTo(null);
        }
        recorderRef.current = null;
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording({ started: Date.now(), elapsed: 0 });
    } catch {
      window.alert("Cream needs microphone access to record a voice message. Allow it in your browser and try again.");
    }
  }

  function stopRecording(cancel: boolean) {
    cancelRecordingRef.current = cancel;
    durationRef.current = recording?.elapsed ?? 0;
    recorderRef.current?.stop();
    setRecording(null);
  }

  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col"
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes("Files")) {
          event.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(event) => {
        if (event.currentTarget === event.target) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        sendFiles(Array.from(event.dataTransfer.files));
      }}
    >
      <div className="flex items-center gap-2 border-b border-[#ECEAE4] bg-white px-3 py-2.5 text-[#111111]">
        <button type="button" onClick={onBack} aria-label="Back" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F4F3EF] text-[#111111] hover:bg-[#ECEAE4]">
          <Icon d={ICONS.back} />
        </button>
        <button type="button" onClick={onOpenInfo} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl py-0.5 pr-2 text-left hover:bg-[#F7F6F3]" title={conversation.is_group ? "Group info" : "Contact info"}>
          <span className="inline-flex shrink-0 rounded-full ring-2 ring-[#ECEAE4]">
            <Avatar name={title} url={avatar} group={conversation.is_group} size="h-9 w-9 text-xs" />
          </span>
          <span className="min-w-0">
            <span className="block truncate font-semibold">{title}</span>
            {subtitle && <span className="block truncate text-xs text-[#6B6A65]">{subtitle}</span>}
          </span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto bg-[#F7F6F3] px-3 py-3" onClick={() => (setMenuFor(null), setReactFor(null))}>
        {!messages ? (
          <p className="pt-10 text-center text-sm text-slate-500">Loading…</p>
        ) : messages.length === 0 ? (
          <p className="mx-auto mt-10 max-w-[260px] rounded-lg bg-white/80 px-3 py-2 text-center text-xs text-slate-600">
            {conversation.is_group ? "Group created. Say hello to everyone." : `This is the start of your chat with ${title}.`}
          </p>
        ) : (
          messages.map((message, index) => {
            const mine = message.sender_id === me;
            const previous = messages[index - 1];
            const newDay = !previous || dayKey(previous.created_at) !== dayKey(message.created_at);
            const firstOfRun = newDay || !previous || previous.sender_id !== message.sender_id;
            const read = mine && !!readThrough && readThrough >= message.created_at;
            const quoted = message.reply_to ? byId.get(message.reply_to) : null;
            const deleted = !!message.deleted_at;
            const media = !deleted && (message.gif_url || message.attachments.some((attachment) => attachment.kind === "image" || attachment.kind === "video"));
            const messageReactions = reactions[message.id] ?? [];
            const grouped = messageReactions.reduce<Record<string, string[]>>((acc, reaction) => {
              (acc[reaction.emoji] ??= []).push(reaction.user_id);
              return acc;
            }, {});
            const myReaction = messageReactions.find((reaction) => reaction.user_id === me)?.emoji ?? null;
            return (
              <div key={message.id} id={`chat-msg-${message.id}`}>
                {newDay && (
                  <div className="my-3 flex justify-center">
                    <span className="rounded-lg bg-white/90 px-3 py-1 text-[11px] font-medium text-slate-600 shadow-sm">{dayLabel(message.created_at)}</span>
                  </div>
                )}
                <div className={`group flex ${mine ? "justify-end" : "justify-start"} ${firstOfRun ? "mt-2" : "mt-0.5"} ${Object.keys(grouped).length ? "mb-3" : ""}`}>
                  <div
                    className={`relative max-w-[82%] rounded-2xl ${media ? "p-1" : "px-3 pb-1 pt-1.5"} text-sm ${mine ? "bg-[color:var(--g-e3ecc9)] text-slate-900" : "border border-[#ECEAE4] bg-white text-slate-900"} ${
                      firstOfRun ? (mine ? "rounded-tr-md" : "rounded-tl-md") : ""
                    }`}
                  >
                    {conversation.is_group && !mine && firstOfRun && (
                      <p className={`mb-0.5 text-xs font-semibold text-brand-olive ${media ? "px-1.5 pt-0.5" : ""}`}>{people[message.sender_id]?.name ?? "Someone"}</p>
                    )}
                    {quoted && !deleted && (
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          document.getElementById(`chat-msg-${quoted.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
                        }}
                        className="mb-1 block w-full rounded-md border-l-4 border-brand-olive bg-black/5 px-2 py-1 text-left"
                      >
                        <span className="block text-xs font-semibold text-brand-olive">{quoted.sender_id === me ? "You" : people[quoted.sender_id]?.name ?? "Someone"}</span>
                        <span className="line-clamp-2 block text-xs text-slate-600">{messageSummary(quoted)}</span>
                      </button>
                    )}
                    {deleted ? (
                      <p className="flex items-center gap-1.5 pr-14 italic text-slate-500">
                        <Icon d={["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z", "m4.9 4.9 14.2 14.2"]} className="h-3.5 w-3.5" />
                        {mine ? "You deleted this message" : "This message was deleted"}
                      </p>
                    ) : (
                      <>
                        {message.gif_url && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={message.gif_url} alt="GIF" className="max-h-56 w-full max-w-[240px] rounded-md" />
                        )}
                        {message.attachments.length > 0 && (
                          <div className="space-y-1">
                            {message.attachments.map((attachment) => (
                              <AttachmentView key={attachment.path} attachment={attachment} url={urlFor(attachment.path)} onOpenImage={setLightbox} />
                            ))}
                          </div>
                        )}
                        {message.body && (
                          <p className={`whitespace-pre-wrap break-words ${media ? "px-1.5 pt-1" : ""}`}>
                            {linkify(message.body)}
                            <span className="invisible ml-2 inline-block w-16" aria-hidden />
                          </p>
                        )}
                        {!message.body && media && <span className="block h-4" />}
                        {!message.body && !media && message.attachments.length > 0 && <span className="block h-4" />}
                      </>
                    )}
                    <span className={`absolute bottom-1 right-2 flex items-center gap-0.5 text-[10px] ${media && !message.body ? "rounded-full bg-black/40 px-1.5 text-white" : "text-slate-500"}`}>
                      {message.edited_at && !deleted && <span className="mr-0.5 italic">edited</span>}
                      {message.pending && message.attachments.length === 0 && message.body === "" ? "Uploading…" : new Date(message.created_at).toLocaleTimeString("en-GB", { hour: "2-digit", hour12: true, minute: "2-digit" }).replace(/\b(am|pm)\b/i, (x) => x.toUpperCase())}
                      {mine && !deleted && <Ticks read={read} pending={message.pending} />}
                    </span>

                    {/* Hover actions */}
                    {!deleted && !message.pending && (
                      <div className={`absolute top-1 ${mine ? "-left-16" : "-right-16"} hidden items-center gap-0.5 group-hover:flex`}>
                        <button
                          type="button"
                          aria-label="React"
                          onClick={(event) => {
                            event.stopPropagation();
                            setReactFor(reactFor === message.id ? null : message.id);
                            setMenuFor(null);
                          }}
                          className="rounded-full bg-white/90 p-1 text-slate-500 shadow-sm hover:text-slate-800"
                        >
                          <Icon d={ICONS.smile} className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          aria-label="More"
                          onClick={(event) => {
                            event.stopPropagation();
                            setMenuFor(menuFor === message.id ? null : message.id);
                            setReactFor(null);
                          }}
                          className="rounded-full bg-white/90 p-1 text-slate-500 shadow-sm hover:text-slate-800"
                        >
                          <Icon d={ICONS.chevron} className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                    {reactFor === message.id && (
                      <div onClick={(event) => event.stopPropagation()} className={`absolute -top-11 z-10 flex gap-0.5 rounded-full bg-white px-1.5 py-1 shadow-lg ring-1 ring-black/5 ${mine ? "right-0" : "left-0"}`}>
                        {QUICK_REACTIONS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => {
                              onReact(message.id, myReaction === emoji ? null : emoji);
                              setReactFor(null);
                            }}
                            className={`rounded-full px-1 text-xl leading-8 hover:scale-125 ${myReaction === emoji ? "bg-brand-olive-tint" : ""}`}
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}
                    {menuFor === message.id && (
                      <div onClick={(event) => event.stopPropagation()} className={`absolute top-7 z-10 w-40 overflow-hidden rounded-lg bg-white py-1 shadow-lg ring-1 ring-black/5 ${mine ? "right-0" : "left-0"}`}>
                        <MenuButton
                          icon={ICONS.reply}
                          label="Reply"
                          onClick={() => {
                            setReplyTo(message);
                            setEditing(null);
                            setMenuFor(null);
                          }}
                        />
                        {message.body && (
                          <MenuButton
                            icon={ICONS.copy}
                            label="Copy"
                            onClick={() => {
                              void navigator.clipboard.writeText(message.body);
                              setMenuFor(null);
                            }}
                          />
                        )}
                        {mine && message.body && (
                          <MenuButton
                            icon={ICONS.edit}
                            label="Edit"
                            onClick={() => {
                              setEditing(message);
                              setReplyTo(null);
                              setDraft(message.body);
                              setMenuFor(null);
                              requestAnimationFrame(resizeInput);
                            }}
                          />
                        )}
                        {mine && (
                          <MenuButton
                            icon={ICONS.trash}
                            label="Delete"
                            danger
                            onClick={() => {
                              setMenuFor(null);
                              if (window.confirm("Delete this message for everyone?")) onDelete(message.id);
                            }}
                          />
                        )}
                      </div>
                    )}

                    {Object.keys(grouped).length > 0 && (
                      <div className={`absolute -bottom-3.5 flex gap-0.5 ${mine ? "right-2" : "left-2"}`}>
                        {Object.entries(grouped).map(([emoji, users]) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => onReact(message.id, users.includes(me) ? null : emoji)}
                            title={users.map((id) => (id === me ? "You" : people[id]?.name ?? "Someone")).join(", ")}
                            className={`flex items-center gap-0.5 rounded-full border bg-white px-1.5 text-xs leading-5 shadow-sm ${users.includes(me) ? "border-brand-olive" : "border-slate-200"}`}
                          >
                            {emoji}
                            {users.length > 1 && <span className="text-[10px] text-slate-500">{users.length}</span>}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-brand-olive/20 backdrop-blur-[1px]">
          <p className="rounded-xl bg-white px-4 py-3 text-sm font-semibold text-brand-olive shadow">Drop to send</p>
        </div>
      )}

      {(replyTo || editing) && (
        <div className="flex items-center gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2">
          <div className="min-w-0 flex-1 rounded-md border-l-4 border-brand-olive bg-white px-2 py-1">
            <p className="text-xs font-semibold text-brand-olive">{editing ? "Edit message" : replyTo?.sender_id === me ? "Replying to yourself" : `Replying to ${people[replyTo?.sender_id ?? ""]?.name ?? "message"}`}</p>
            <p className="truncate text-xs text-slate-600">{messageSummary((editing ?? replyTo) as Message)}</p>
          </div>
          <button
            type="button"
            aria-label="Cancel"
            onClick={() => {
              if (editing) setDraft("");
              setReplyTo(null);
              setEditing(null);
            }}
            className="rounded-full p-1 text-slate-500 hover:bg-slate-200"
          >
            <Icon d={ICONS.close} className="h-4 w-4" />
          </button>
        </div>
      )}

      {panel === "emoji" && (
        <div className="border-t border-slate-200">
          <EmojiPicker
            onEmojiClick={(data: EmojiClickData) => {
              setDraft((current) => current + data.emoji);
              inputRef.current?.focus();
            }}
            emojiStyle={EmojiStyle.NATIVE}
            lazyLoadEmojis
            previewConfig={{ showPreview: false }}
            width="100%"
            height={320}
            skinTonesDisabled
          />
        </div>
      )}
      {panel === "gif" && (
        <GifPicker
          onClose={() => setPanel("none")}
          onPick={(url) => {
            onSend({ body: "", gifUrl: url, replyTo: replyTo?.id ?? null });
            setReplyTo(null);
            setPanel("none");
          }}
        />
      )}
      {panel === "attach" && (
        <div className="flex gap-2 border-t border-slate-200 bg-white px-3 py-2">
          <button type="button" onClick={() => mediaInputRef.current?.click()} className="flex flex-1 items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100">
            <span className="flex h-8 w-8 items-center justify-center rounded-full text-white" style={{ background: "#7F66FF" }}>
              <Icon d={ICONS.image} className="h-4 w-4" />
            </span>
            Photos & videos
          </button>
          <button type="button" onClick={() => fileInputRef.current?.click()} className="flex flex-1 items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-olive text-white">
              <Icon d={ICONS.file} className="h-4 w-4" />
            </span>
            Document
          </button>
        </div>
      )}
      <input
        ref={mediaInputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        hidden
        onChange={(event) => {
          sendFiles(Array.from(event.target.files ?? []));
          event.target.value = "";
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          sendFiles(Array.from(event.target.files ?? []));
          event.target.value = "";
        }}
      />

      {recording ? (
        <div className="flex items-center gap-3 border-t border-slate-200 bg-white p-2">
          <button type="button" onClick={() => stopRecording(true)} aria-label="Cancel recording" className="rounded-full p-2 text-rose-600 hover:bg-rose-50">
            <Icon d={ICONS.trash} />
          </button>
          <span className="flex flex-1 items-center gap-2 text-sm text-slate-700">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-500" />
            Recording {formatDuration(recording.elapsed)}
          </span>
          <button type="button" onClick={() => stopRecording(false)} aria-label="Send voice message" className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-olive text-white hover:opacity-90">
            <Icon d={ICONS.send} />
          </button>
        </div>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
          className="flex items-end gap-1 border-t border-slate-200 bg-white p-2"
        >
          <button type="button" aria-label="Emoji" onClick={() => setPanel(panel === "emoji" ? "none" : "emoji")} className={`rounded-full p-2 hover:bg-slate-100 ${panel === "emoji" ? "text-brand-olive" : "text-slate-500"}`}>
            <Icon d={ICONS.smile} />
          </button>
          {!editing && (
            <>
              <button type="button" aria-label="GIF" onClick={() => setPanel(panel === "gif" ? "none" : "gif")} className={`rounded-full px-1.5 py-2 text-[11px] font-bold hover:bg-slate-100 ${panel === "gif" ? "text-brand-olive" : "text-slate-500"}`}>
                <span className="rounded border-2 border-current px-0.5 leading-none">GIF</span>
              </button>
              <button type="button" aria-label="Attach" onClick={() => setPanel(panel === "attach" ? "none" : "attach")} className={`rounded-full p-2 hover:bg-slate-100 ${panel === "attach" ? "text-brand-olive" : "text-slate-500"}`}>
                <Icon d={ICONS.clip} />
              </button>
            </>
          )}
          <textarea
            ref={inputRef}
            value={draft}
            rows={1}
            onChange={(event) => {
              setDraft(event.target.value);
              resizeInput();
              onTyping();
            }}
            onPaste={(event) => {
              const files = Array.from(event.clipboardData.files);
              if (files.length && !editing) {
                event.preventDefault();
                sendFiles(files);
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                submit();
              }
              if (event.key === "Escape" && (replyTo || editing)) {
                setReplyTo(null);
                if (editing) setDraft("");
                setEditing(null);
              }
            }}
            placeholder={editing ? "Edit message" : "Type a message"}
            className="max-h-[120px] min-h-[40px] flex-1 resize-none rounded-2xl border-0 bg-slate-100 px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-olive/40"
          />
          {draft.trim() || editing ? (
            <button type="submit" aria-label={editing ? "Save" : "Send"} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-olive text-white hover:opacity-90">
              <Icon d={editing ? ["M20 6 9 17l-5-5"] : ICONS.send} />
            </button>
          ) : (
            <button type="button" aria-label="Record a voice message" onClick={() => void startRecording()} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-olive text-white hover:opacity-90">
              <Icon d={ICONS.mic} />
            </button>
          )}
        </form>
      )}

      {lightbox && (
        <div className="absolute inset-0 z-30 flex flex-col bg-black/90" onClick={() => setLightbox(null)}>
          <div className="flex justify-end gap-2 p-2">
            <a href={lightbox} target="_blank" rel="noopener noreferrer" onClick={(event) => event.stopPropagation()} className="rounded-full p-2 text-white hover:bg-white/10" aria-label="Open full size">
              <Icon d={ICONS.download} />
            </a>
            <button type="button" aria-label="Close" className="rounded-full p-2 text-white hover:bg-white/10">
              <Icon d={ICONS.close} />
            </button>
          </div>
          <div className="flex flex-1 items-center justify-center p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={lightbox} alt="" className="max-h-full max-w-full object-contain" onClick={(event) => event.stopPropagation()} />
          </div>
        </div>
      )}
    </div>
  );
}
