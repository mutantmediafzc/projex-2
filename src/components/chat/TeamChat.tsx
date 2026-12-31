"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";
import ChatThread, { type OutgoingMessage } from "./ChatThread";
import ChatInfo from "./ChatInfo";
import {
  Avatar,
  GroupIcon,
  MESSAGE_FIELDS,
  ONLINE_MS,
  kindOf,
  listTime,
  messageSummary,
  normaliseMessage,
  playChime,
  presenceLabel,
  unlockAudio,
  type Attachment,
  type Conversation,
  type Member,
  type Message,
  type Person,
  type Reaction,
} from "./chatUtils";

/* Team chat: WhatsApp-style messaging between staff, one-to-one or in groups (tables team_chat_*). */

type View =
  | { kind: "list" }
  | { kind: "chat"; id: string }
  | { kind: "new" }
  | { kind: "group" }
  | { kind: "info"; id: string; personId: string | null; from: "chat" | "info" };

const HIDDEN_ROUTES = ["/roca", "/login", "/sign", "/social-media/view", "/seo/view", "/email-whatsapp/view", "/portal", "/timeline", "/strategy", "/reports", "/public", "/project-completion", "/elitestory", "/forms"];
const BUCKET = "team-chat";
const MAX_FILE_BYTES = 50 * 1024 * 1024;

function safeName(name: string) {
  return name.replace(/[^\w.-]+/g, "_").slice(-80) || "file";
}

export default function TeamChat() {
  const pathname = usePathname();
  const hidden = HIDDEN_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));

  const [me, setMe] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  // Going to another page closes the chat (state adjusted during render, not in an effect).
  const [chatPath, setChatPath] = useState(pathname);
  if (chatPath !== pathname) {
    setChatPath(pathname);
    if (open) setOpen(false);
  }
  const [view, setView] = useState<View>({ kind: "list" });
  const [people, setPeople] = useState<Record<string, Person>>({});
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [messages, setMessages] = useState<Record<string, Message[]>>({});
  const [reactions, setReactions] = useState<Record<string, Reaction[]>>({});
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [typing, setTyping] = useState<Record<string, number>>({});
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [presence, setPresence] = useState<Record<string, string>>({});
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  const viewRef = useRef(view);
  const openRef = useRef(open);
  const conversationIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    viewRef.current = view;
    openRef.current = open;
  }, [view, open]);
  useEffect(() => {
    conversationIdsRef.current = new Set(conversations.map((item) => item.id));
  }, [conversations]);

  const loadList = useCallback(async () => {
    const [convRes, memberRes, unreadRes] = await Promise.all([
      supabaseClient.from("team_chat_conversations").select("id, is_group, name, last_message_at, last_message_preview, last_message_sender").order("last_message_at", { ascending: false }),
      supabaseClient.from("team_chat_members").select("conversation_id, user_id, last_read_at"),
      supabaseClient.rpc("team_chat_unread_counts"),
    ]);
    if (convRes.error) {
      setError(convRes.error.message);
      return;
    }
    setConversations((convRes.data ?? []) as Conversation[]);
    setMembers((memberRes.data ?? []) as Member[]);
    const counts: Record<string, number> = {};
    ((unreadRes.data ?? []) as { conversation_id: string; unread: number }[]).forEach((row) => {
      counts[row.conversation_id] = Number(row.unread);
    });
    setUnread(counts);
    setLoaded(true);
  }, []);

  // Signed links for private attachments (an hour each).
  const resolveUrls = useCallback(async (paths: string[]) => {
    const missing = paths.filter(Boolean);
    if (!missing.length) return;
    try {
      const { data } = await supabaseClient.storage.from(BUCKET).createSignedUrls(missing, 3600);
      const map: Record<string, string> = {};
      (data ?? []).forEach((item) => {
        if (item.path && item.signedUrl) map[item.path] = item.signedUrl;
      });
      setUrls((current) => ({ ...current, ...map }));
    } catch {
      // Attachments show "Loading…" until the links come back; nothing else depends on them.
    }
  }, []);

  // Who I am, the staff list and my chats.
  useEffect(() => {
    if (hidden) return;
    let alive = true;
    void (async () => {
      const { data } = await supabaseClient.auth.getUser();
      if (!alive || !data.user) return;
      setMe(data.user.id);
      const { data: users } = await supabaseClient.from("users").select("id, full_name, email, avatar_url, job_title, is_active");
      if (!alive) return;
      const map: Record<string, Person> = {};
      ((users ?? []) as { id: string; full_name: string | null; email: string | null; avatar_url: string | null; job_title: string | null; is_active: boolean | null }[]).forEach((user) => {
        map[user.id] = { id: user.id, name: user.full_name || user.email || "Unknown", avatar: user.avatar_url, title: user.job_title, active: user.is_active !== false };
      });
      setPeople(map);
      void loadList();
    })();
    return () => {
      alive = false;
    };
  }, [hidden, loadList]);

  // "Online" / "last seen": check in now and every minute while Cream is open and visible.
  useEffect(() => {
    if (!me || hidden) return;
    let alive = true;
    const beat = () => {
      if (document.visibilityState !== "visible") return;
      const at = new Date().toISOString();
      setPresence((current) => ({ ...current, [me]: at }));
      // Supabase only sends a query once it is awaited or .then() is called.
      void supabaseClient.from("team_chat_presence").upsert({ user_id: me, last_seen_at: at }).then(() => undefined);
    };
    beat();
    void supabaseClient
      .from("team_chat_presence")
      .select("user_id, last_seen_at")
      .then(({ data }) => {
        if (!alive) return;
        const map: Record<string, string> = {};
        ((data ?? []) as { user_id: string; last_seen_at: string }[]).forEach((row) => {
          map[row.user_id] = row.last_seen_at;
        });
        setPresence((current) => ({ ...map, ...(current[me] ? { [me]: current[me] } : {}) }));
      });
    const timer = window.setInterval(beat, 60000);
    const clock = window.setInterval(() => setNow(Date.now()), 30000);
    document.addEventListener("visibilitychange", beat);
    return () => {
      alive = false;
      window.clearInterval(timer);
      window.clearInterval(clock);
      document.removeEventListener("visibilitychange", beat);
    };
  }, [me, hidden]);

  const markRead = useCallback(
    async (conversationId: string) => {
      if (!me) return;
      const at = new Date().toISOString();
      setUnread((current) => ({ ...current, [conversationId]: 0 }));
      setMembers((current) => current.map((member) => (member.conversation_id === conversationId && member.user_id === me ? { ...member, last_read_at: at } : member)));
      await supabaseClient.from("team_chat_members").update({ last_read_at: at }).eq("conversation_id", conversationId).eq("user_id", me);
    },
    [me],
  );

  // Live: messages (new, edited, deleted), reactions, read receipts, presence and renamed groups.
  useEffect(() => {
    if (!me || hidden) return;
    const channel = supabaseClient
      .channel(`team-chat-${me}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "team_chat_messages" }, (payload) => {
        const message = normaliseMessage(payload.new as Record<string, unknown>);
        if (message.attachments.length) void resolveUrls(message.attachments.map((attachment) => attachment.path));
        setMessages((current) => {
          const list = current[message.conversation_id];
          if (!list) return current;
          if (list.some((item) => item.id === message.id)) return current;
          return { ...current, [message.conversation_id]: [...list, message] };
        });
        setTyping((current) => ({ ...current, [`${message.conversation_id}:${message.sender_id}`]: 0 }));
        const known = conversationIdsRef.current.has(message.conversation_id);
        setConversations((current) => {
          if (!current.some((item) => item.id === message.conversation_id)) return current;
          return current
            .map((item) =>
              item.id === message.conversation_id ? { ...item, last_message_at: message.created_at, last_message_preview: messageSummary(message).slice(0, 140), last_message_sender: message.sender_id } : item,
            )
            .sort((a, b) => b.last_message_at.localeCompare(a.last_message_at));
        });
        if (!known) {
          // A chat someone just started with me: load it.
          void loadList();
          if (message.sender_id !== me) playChime();
          if (message.sender_id !== me && !openRef.current) {
            setView({ kind: "list" });
            setOpen(true);
          }
          return;
        }
        if (message.sender_id === me) return;
        const currentView = viewRef.current;
        const looking = openRef.current && currentView.kind === "chat" && currentView.id === message.conversation_id && document.visibilityState === "visible";
        if (looking) void markRead(message.conversation_id);
        else {
          setUnread((counts) => ({ ...counts, [message.conversation_id]: (counts[message.conversation_id] ?? 0) + 1 }));
          playChime();
          // Closed: pop the chat open on the chats list (not straight into the message), like a notification.
          if (!openRef.current) {
            setView({ kind: "list" });
            setOpen(true);
          }
        }
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "team_chat_messages" }, (payload) => {
        const message = normaliseMessage(payload.new as Record<string, unknown>);
        setMessages((current) => {
          const list = current[message.conversation_id];
          if (!list) return current;
          return { ...current, [message.conversation_id]: list.map((item) => (item.id === message.id ? message : item)) };
        });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "team_chat_reactions" }, (payload) => {
        const added = payload.eventType !== "DELETE" ? (payload.new as Reaction) : null;
        const removed = payload.eventType === "DELETE" ? (payload.old as Reaction) : null;
        const target = (added ?? removed) as Reaction | null;
        if (!target?.message_id) return;
        setReactions((current) => {
          const list = (current[target.message_id] ?? []).filter((reaction) => reaction.user_id !== target.user_id);
          return { ...current, [target.message_id]: added ? [...list, added] : list };
        });
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "team_chat_members" }, (payload) => {
        const row = payload.new as Member;
        setMembers((current) => current.map((member) => (member.conversation_id === row.conversation_id && member.user_id === row.user_id ? { ...member, last_read_at: row.last_read_at } : member)));
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "team_chat_members" }, () => void loadList())
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "team_chat_members" }, () => void loadList())
      .on("postgres_changes", { event: "*", schema: "public", table: "team_chat_presence" }, (payload) => {
        const row = payload.new as { user_id?: string; last_seen_at?: string };
        if (row.user_id && row.last_seen_at) setPresence((current) => ({ ...current, [row.user_id as string]: row.last_seen_at as string }));
        setNow(Date.now());
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "team_chat_conversations" }, (payload) => {
        const row = payload.new as Conversation;
        setConversations((current) => current.map((item) => (item.id === row.id ? { ...item, name: row.name } : item)));
      })
      .subscribe();
    return () => {
      void supabaseClient.removeChannel(channel);
    };
  }, [me, hidden, loadList, markRead, resolveUrls]);

  // "typing…" for the open chat (broadcast, nothing stored).
  const openChatId = view.kind === "chat" ? view.id : null;
  const typingChannelRef = useRef<ReturnType<typeof supabaseClient.channel> | null>(null);
  const lastTypingSent = useRef(0);
  useEffect(() => {
    if (!me || !openChatId) return;
    const channel = supabaseClient
      .channel(`team-chat-typing-${openChatId}`)
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        const userId = (payload as { user_id?: string }).user_id;
        if (userId && userId !== me) setTyping((current) => ({ ...current, [`${openChatId}:${userId}`]: Date.now() }));
      })
      .subscribe();
    typingChannelRef.current = channel;
    const tick = window.setInterval(() => setNow(Date.now()), 1500);
    return () => {
      window.clearInterval(tick);
      typingChannelRef.current = null;
      void supabaseClient.removeChannel(channel);
    };
  }, [me, openChatId]);

  const sendTyping = useCallback(() => {
    if (!me || Date.now() - lastTypingSent.current < 2500) return;
    lastTypingSent.current = Date.now();
    void typingChannelRef.current?.send({ type: "broadcast", event: "typing", payload: { user_id: me } });
  }, [me]);

  const totalUnread = Object.values(unread).reduce((sum, value) => sum + (value || 0), 0);

  const membersOf = useCallback((conversationId: string) => members.filter((member) => member.conversation_id === conversationId), [members]);

  const otherId = useCallback(
    (conversation: Conversation) => (conversation.is_group ? null : membersOf(conversation.id).find((member) => member.user_id !== me)?.user_id ?? null),
    [membersOf, me],
  );
  const isOnline = (userId: string | null) => !!userId && !!presence[userId] && now - new Date(presence[userId]).getTime() < ONLINE_MS;

  const chatTitle = useCallback(
    (conversation: Conversation) => {
      if (conversation.is_group) return conversation.name || "Group";
      const other = otherId(conversation);
      return (other && people[other]?.name) || "Unknown";
    },
    [otherId, people],
  );

  const chatAvatar = useCallback(
    (conversation: Conversation) => {
      const other = otherId(conversation);
      return (other && people[other]?.avatar) || null;
    },
    [otherId, people],
  );

  async function openChat(id: string) {
    setView({ kind: "chat", id });
    if (!messages[id]) {
      const { data } = await supabaseClient.from("team_chat_messages").select(MESSAGE_FIELDS).eq("conversation_id", id).order("created_at", { ascending: false }).limit(300);
      const list = ((data ?? []) as Record<string, unknown>[]).map(normaliseMessage).reverse();
      setMessages((current) => ({ ...current, [id]: list }));
      void resolveUrls(list.flatMap((message) => message.attachments.map((attachment) => attachment.path)));
      const ids = list.map((message) => message.id);
      if (ids.length) {
        const { data: rows } = await supabaseClient.from("team_chat_reactions").select("message_id, user_id, emoji").in("message_id", ids);
        const map: Record<string, Reaction[]> = {};
        ((rows ?? []) as Reaction[]).forEach((reaction) => (map[reaction.message_id] ??= []).push(reaction));
        setReactions((current) => ({ ...current, ...map }));
      }
    }
    void markRead(id);
  }

  async function startDirect(userId: string) {
    setError(null);
    const { data, error: rpcError } = await supabaseClient.rpc("team_chat_start_direct", { other: userId });
    if (rpcError || !data) {
      setError(rpcError?.message ?? "Couldn't open the chat.");
      return;
    }
    await loadList();
    void openChat(data as string);
  }

  async function createGroup(name: string, ids: string[]) {
    setError(null);
    const { data, error: rpcError } = await supabaseClient.rpc("team_chat_create_group", { group_name: name, member_ids: ids });
    if (rpcError || !data) {
      setError(rpcError?.message ?? "Couldn't create the group.");
      return;
    }
    await loadList();
    void openChat(data as string);
  }

  async function upload(conversationId: string, file: Blob, name: string, duration?: number): Promise<Attachment | null> {
    if (file.size > MAX_FILE_BYTES) {
      setError(`${name} is larger than 50 MB.`);
      return null;
    }
    const path = `${conversationId}/${crypto.randomUUID()}-${safeName(name)}`;
    const mime = file.type || "application/octet-stream";
    const { error: uploadError } = await supabaseClient.storage.from(BUCKET).upload(path, file, { contentType: mime, upsert: false });
    if (uploadError) {
      setError(`Couldn't upload ${name}: ${uploadError.message}`);
      return null;
    }
    return { path, name, size: file.size, mime, kind: kindOf(mime), ...(duration ? { duration } : {}) };
  }

  async function send(conversationId: string, outgoing: OutgoingMessage) {
    if (!me) return;
    const text = outgoing.body.trim();
    const tempId = `pending-${Date.now()}`;
    const temp: Message = {
      id: tempId,
      conversation_id: conversationId,
      sender_id: me,
      body: text || (outgoing.files?.length || outgoing.voice ? "" : ""),
      created_at: new Date().toISOString(),
      attachments: [],
      gif_url: outgoing.gifUrl ?? null,
      reply_to: outgoing.replyTo ?? null,
      edited_at: null,
      deleted_at: null,
      pending: true,
    };
    setMessages((current) => ({ ...current, [conversationId]: [...(current[conversationId] ?? []), temp] }));

    let attachments: Attachment[] = [];
    if (outgoing.files?.length) {
      const uploaded = await Promise.all(outgoing.files.map((file) => upload(conversationId, file, file.name)));
      attachments = uploaded.filter((item): item is Attachment => !!item);
    }
    if (outgoing.voice) {
      const extension = outgoing.voice.blob.type.includes("ogg") ? "ogg" : outgoing.voice.blob.type.includes("mp4") ? "m4a" : "webm";
      const voice = await upload(conversationId, outgoing.voice.blob, `voice-message.${extension}`, Math.round(outgoing.voice.duration));
      if (voice) attachments = [voice];
    }
    const nothing = !text && !attachments.length && !outgoing.gifUrl;
    if (nothing) {
      setMessages((current) => ({ ...current, [conversationId]: (current[conversationId] ?? []).filter((item) => item.id !== tempId) }));
      return;
    }
    if (attachments.length) void resolveUrls(attachments.map((attachment) => attachment.path));
    const { data, error: insertError } = await supabaseClient
      .from("team_chat_messages")
      .insert({ conversation_id: conversationId, body: text, attachments, gif_url: outgoing.gifUrl ?? null, reply_to: outgoing.replyTo ?? null })
      .select(MESSAGE_FIELDS)
      .single();
    if (insertError || !data) {
      setMessages((current) => ({ ...current, [conversationId]: (current[conversationId] ?? []).filter((item) => item.id !== tempId) }));
      setError("Couldn't send. Check your connection and try again.");
      return;
    }
    const saved = normaliseMessage(data as Record<string, unknown>);
    setMessages((current) => {
      const list = (current[conversationId] ?? []).filter((item) => item.id !== tempId && item.id !== saved.id);
      return { ...current, [conversationId]: [...list, saved] };
    });
    void loadList();
  }

  async function edit(conversationId: string, id: string, body: string) {
    const at = new Date().toISOString();
    setMessages((current) => ({ ...current, [conversationId]: (current[conversationId] ?? []).map((item) => (item.id === id ? { ...item, body, edited_at: at } : item)) }));
    const { error: updateError } = await supabaseClient.from("team_chat_messages").update({ body, edited_at: at }).eq("id", id);
    if (updateError) setError("Couldn't save the edit.");
  }

  async function remove(conversationId: string, id: string) {
    const at = new Date().toISOString();
    setMessages((current) => ({
      ...current,
      [conversationId]: (current[conversationId] ?? []).map((item) => (item.id === id ? { ...item, body: "", attachments: [], gif_url: null, deleted_at: at } : item)),
    }));
    const { error: updateError } = await supabaseClient.from("team_chat_messages").update({ body: "", attachments: [], gif_url: null, deleted_at: at }).eq("id", id);
    if (updateError) setError("Couldn't delete the message.");
  }

  async function react(id: string, emoji: string | null) {
    if (!me) return;
    setReactions((current) => {
      const list = (current[id] ?? []).filter((reaction) => reaction.user_id !== me);
      return { ...current, [id]: emoji ? [...list, { message_id: id, user_id: me, emoji }] : list };
    });
    const result = emoji
      ? await supabaseClient.from("team_chat_reactions").upsert({ message_id: id, user_id: me, emoji })
      : await supabaseClient.from("team_chat_reactions").delete().eq("message_id", id).eq("user_id", me);
    if (result.error) setError("Couldn't save the reaction.");
  }

  if (hidden || !me) return null;

  const current = view.kind === "chat" || view.kind === "info" ? conversations.find((item) => item.id === view.id) ?? null : null;

  let subtitle: React.ReactNode = "";
  if (current && view.kind === "chat") {
    const typers = membersOf(current.id)
      .filter((member) => member.user_id !== me && now - (typing[`${current.id}:${member.user_id}`] ?? 0) < 4000)
      .map((member) => people[member.user_id]?.name.split(" ")[0] ?? "Someone");
    if (typers.length) subtitle = <span className="font-medium text-[color:var(--g-3b6e1f)]">{current.is_group ? `${typers.join(", ")} ${typers.length > 1 ? "are" : "is"} typing…` : "typing…"}</span>;
    else if (current.is_group)
      subtitle = membersOf(current.id)
        .map((member) => (member.user_id === me ? "You" : people[member.user_id]?.name.split(" ")[0] ?? "Someone"))
        .sort((a, b) => (a === "You" ? 1 : b === "You" ? -1 : a.localeCompare(b)))
        .join(", ");
    else {
      const other = otherId(current);
      subtitle = presenceLabel(presence[other ?? ""], now) || (other && people[other]?.title) || "";
    }
  }

  return (
    <>
      <TeamChatBridge
        open={open}
        unread={totalUnread}
        onToggle={() => {
          setOpen((value) => !value);
          if (!open && view.kind === "chat") void markRead(view.id);
        }}
      />
      <button
        type="button"
        onClick={() => {
          setOpen((value) => !value);
          if (!open && view.kind === "chat") void markRead(view.id);
        }}
        aria-label={open ? "Close team chat" : `Open team chat${totalUnread ? `, ${totalUnread} unread` : ""}`}
        className={`fixed bottom-[calc(env(safe-area-inset-bottom)+92px)] right-4 z-[70] hidden h-12 w-12 items-center justify-center rounded-full bg-brand-olive text-white shadow-lg transition-transform hover:scale-105 sm:bottom-6 sm:right-6 sm:flex sm:h-14 sm:w-14`}
        style={{ marginBottom: "env(safe-area-inset-bottom)" }}
      >
        {open ? (
          <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        ) : (
          <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
        )}
        {!open && totalUnread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[11px] font-bold text-white ring-2 ring-white">
            {totalUnread > 99 ? "99+" : totalUnread}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Team chat"
          className="cream-page fixed inset-0 z-[95] flex flex-col overflow-hidden bg-white sm:inset-auto sm:bottom-24 sm:right-6 sm:z-[70] sm:h-[min(640px,calc(100dvh-11rem))] sm:w-[420px] sm:rounded-[28px] sm:border sm:border-[#ECEAE4] sm:shadow-[0_24px_60px_rgba(17,17,17,0.14)]"
          // Phones: a full screen of its own (over the top bar and dock), like a messaging app.
          style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          {view.kind === "list" && (
            <ChatList
              conversations={conversations}
              loaded={loaded}
              me={me}
              people={people}
              unread={unread}
              title={chatTitle}
              avatar={chatAvatar}
              online={(conversation) => isOnline(otherId(conversation))}
              onOpen={(id) => void openChat(id)}
              onNew={() => setView({ kind: "new" })}
              onClose={() => setOpen(false)}
            />
          )}
          {view.kind === "new" && <NewChat me={me} people={people} onBack={() => setView({ kind: "list" })} onPick={(id) => void startDirect(id)} onGroup={() => setView({ kind: "group" })} />}
          {view.kind === "group" && <NewGroup me={me} people={people} onBack={() => setView({ kind: "new" })} onCreate={(name, ids) => void createGroup(name, ids)} />}
          {view.kind === "chat" && current && (
            <ChatThread
              conversation={current}
              me={me}
              people={people}
              members={membersOf(current.id)}
              messages={messages[current.id]}
              reactions={reactions}
              title={chatTitle(current)}
              avatar={chatAvatar(current)}
              subtitle={subtitle}
              urlFor={(path) => urls[path]}
              onBack={() => {
                setView({ kind: "list" });
                void loadList();
              }}
              onOpenInfo={() => setView({ kind: "info", id: current.id, personId: current.is_group ? null : otherId(current), from: "chat" })}
              onSend={(message) => void send(current.id, message)}
              onEdit={(id, body) => void edit(current.id, id, body)}
              onDelete={(id) => void remove(current.id, id)}
              onReact={(id, emoji) => void react(id, emoji)}
              onTyping={sendTyping}
            />
          )}
          {view.kind === "info" && current && (
            <ChatInfo
              conversation={current}
              personId={view.personId}
              me={me}
              people={people}
              members={membersOf(current.id)}
              messages={messages[current.id]}
              presence={presence}
              now={now}
              urlFor={(path) => urls[path]}
              onBack={() => setView(view.from === "info" ? { kind: "info", id: current.id, personId: null, from: "chat" } : { kind: "chat", id: current.id })}
              onMessage={(userId) => void startDirect(userId)}
              onOpenPerson={(userId) => setView({ kind: "info", id: current.id, personId: userId, from: "info" })}
              onChanged={() => void loadList()}
              onLeft={() => {
                setView({ kind: "list" });
                void loadList();
              }}
            />
          )}
          {error && (
            <button type="button" onClick={() => setError(null)} className="border-t border-rose-200 bg-rose-50 px-4 py-2 text-left text-xs text-rose-700">
              {error} (tap to dismiss)
            </button>
          )}
        </div>
      )}
    </>
  );
}

function PanelHeader({ children }: { children: React.ReactNode }) {
  return <div className="flex items-center gap-3 border-b border-[#ECEAE4] bg-white px-4 py-3 text-[#111111]">{children}</div>;
}

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="Back" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F4F3EF] text-[#111111] hover:bg-[#ECEAE4]">
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="m15 18-6-6 6-6" />
      </svg>
    </button>
  );
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  return (
    <div className="border-b border-slate-100 p-2">
      <div className="relative">
        <svg className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.35-4.35" />
        </svg>
        <input
          type="search"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          className="h-9 w-full rounded-full border-0 bg-slate-100 pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-olive/40"
        />
      </div>
    </div>
  );
}

function ChatList({
  conversations,
  loaded,
  me,
  people,
  unread,
  title,
  avatar,
  online,
  onOpen,
  onNew,
  onClose,
}: {
  conversations: Conversation[];
  loaded: boolean;
  me: string;
  people: Record<string, Person>;
  unread: Record<string, number>;
  title: (conversation: Conversation) => string;
  avatar: (conversation: Conversation) => string | null;
  online: (conversation: Conversation) => boolean;
  onOpen: (id: string) => void;
  onNew: () => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const visible = conversations.filter((conversation) => !term || title(conversation).toLowerCase().includes(term) || (conversation.last_message_preview ?? "").toLowerCase().includes(term));

  return (
    <>
      <PanelHeader>
        <div className="min-w-0 flex-1">
          <p className="text-[26px] font-semibold leading-tight tracking-[-0.03em] sm:text-[17px] sm:tracking-[-0.015em]">Messages</p>
          <p className="text-xs text-[#6B6A65]">Message anyone at Mutant Media</p>
        </div>
        <button type="button" onClick={onNew} aria-label="New chat" title="New chat" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F4F3EF] text-[#111111] hover:bg-[#ECEAE4]">
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
          </svg>
        </button>
        <button type="button" onClick={onClose} aria-label="Close messages" title="Close" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F4F3EF] text-[#111111] hover:bg-[#ECEAE4]">
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>
      </PanelHeader>
      <SearchBox value={search} onChange={setSearch} placeholder="Search chats" />
      <div className="flex-1 overflow-y-auto">
        {!loaded ? (
          <div className="space-y-3 p-4">
            {Array.from({ length: 5 }).map((_, index) => (
              <div key={index} className="h-10 animate-pulse rounded-lg bg-slate-100" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
            <p className="text-sm text-slate-500">{conversations.length ? "No chats match your search." : "No chats yet. Start one with anyone on the team."}</p>
            {!conversations.length && (
              <button type="button" onClick={onNew} className="rounded-full bg-brand-olive px-4 py-2 text-sm font-semibold text-white hover:opacity-90">
                Start a chat
              </button>
            )}
          </div>
        ) : (
          <ul>
            {visible.map((conversation) => {
              const count = unread[conversation.id] ?? 0;
              const sender = conversation.last_message_sender;
              const prefix = !conversation.last_message_preview ? "" : sender === me ? "You: " : conversation.is_group && sender ? `${(people[sender]?.name ?? "").split(" ")[0]}: ` : "";
              const name = title(conversation);
              return (
                <li key={conversation.id}>
                  <button type="button" onClick={() => onOpen(conversation.id)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-50">
                    <Avatar name={name} url={avatar(conversation)} group={conversation.is_group} online={online(conversation)} size="h-11 w-11 text-sm" />
                    <span className="min-w-0 flex-1 border-b border-slate-100 pb-2.5">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate font-medium text-slate-900">{name}</span>
                        <span className={`shrink-0 text-[11px] ${count ? "font-semibold text-brand-olive" : "text-slate-400"}`}>{listTime(conversation.last_message_at)}</span>
                      </span>
                      <span className="mt-0.5 flex items-center justify-between gap-2">
                        <span className={`truncate text-sm ${count ? "font-medium text-slate-800" : "text-slate-500"}`}>
                          {conversation.last_message_preview ? `${prefix}${conversation.last_message_preview}` : conversation.is_group ? "Group created" : "Say hello"}
                        </span>
                        {count > 0 && <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-brand-olive px-1.5 text-[11px] font-bold text-white">{count}</span>}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}

function PeopleList({ me, people, search, selected, onToggle }: { me: string; people: Record<string, Person>; search: string; selected?: string[]; onToggle: (id: string) => void }) {
  const term = search.trim().toLowerCase();
  const list = Object.values(people)
    .filter((person) => person.id !== me && person.active && (!term || person.name.toLowerCase().includes(term) || (person.title ?? "").toLowerCase().includes(term)))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (!list.length) return <p className="p-6 text-center text-sm text-slate-500">No one matches your search.</p>;
  return (
    <ul>
      {list.map((person) => {
        const on = selected?.includes(person.id);
        return (
          <li key={person.id}>
            <button type="button" onClick={() => onToggle(person.id)} className="flex w-full items-center gap-3 px-4 py-2 text-left hover:bg-slate-50">
              <Avatar name={person.name} url={person.avatar} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-slate-900">{person.name}</span>
                {person.title && <span className="block truncate text-xs text-slate-500">{person.title}</span>}
              </span>
              {selected && (
                <span className={`flex h-5 w-5 items-center justify-center rounded-full border-2 ${on ? "border-brand-olive bg-brand-olive text-white" : "border-slate-300"}`}>
                  {on && (
                    <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" aria-hidden>
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                  )}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function NewChat({ me, people, onBack, onPick, onGroup }: { me: string; people: Record<string, Person>; onBack: () => void; onPick: (id: string) => void; onGroup: () => void }) {
  const [search, setSearch] = useState("");
  return (
    <>
      <PanelHeader>
        <BackButton onClick={onBack} />
        <p className="font-semibold">New chat</p>
      </PanelHeader>
      <SearchBox value={search} onChange={setSearch} placeholder="Search name or job title" />
      <div className="flex-1 overflow-y-auto">
        <button type="button" onClick={onGroup} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-50">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-brown text-white">
            <span className="h-5 w-5">
              <GroupIcon />
            </span>
          </span>
          <span className="font-medium text-slate-900">New group</span>
        </button>
        <p className="px-4 pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Team</p>
        <PeopleList me={me} people={people} search={search} onToggle={onPick} />
      </div>
    </>
  );
}

function NewGroup({ me, people, onBack, onCreate }: { me: string; people: Record<string, Person>; onBack: () => void; onCreate: (name: string, ids: string[]) => void }) {
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const ready = name.trim() && selected.length > 0;
  return (
    <>
      <PanelHeader>
        <BackButton onClick={onBack} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">New group</p>
          <p className="text-xs text-[#6B6A65]">{selected.length ? `${selected.length} selected` : "Add people"}</p>
        </div>
      </PanelHeader>
      <div className="border-b border-slate-100 px-4 py-3">
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Group name"
          maxLength={80}
          className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
        />
        {selected.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {selected.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setSelected((current) => current.filter((value) => value !== id))}
                className="inline-flex items-center gap-1 rounded-full bg-brand-olive-tint py-0.5 pl-0.5 pr-2 text-xs font-medium text-brand-brown"
              >
                <Avatar name={people[id]?.name ?? "?"} url={people[id]?.avatar} size="h-5 w-5 text-[9px]" />
                {people[id]?.name.split(" ")[0]} ×
              </button>
            ))}
          </div>
        )}
      </div>
      <SearchBox value={search} onChange={setSearch} placeholder="Search name or job title" />
      <div className="flex-1 overflow-y-auto">
        <PeopleList me={me} people={people} search={search} selected={selected} onToggle={(id) => setSelected((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]))} />
      </div>
      <div className="border-t border-slate-200 p-3">
        <button
          type="button"
          disabled={!ready}
          onClick={() => onCreate(name.trim(), selected)}
          className="h-10 w-full rounded-full bg-brand-olive text-sm font-semibold text-white hover:opacity-90 disabled:opacity-40"
        >
          Create group
        </button>
      </div>
    </>
  );
}


/**
 * Phones open team chat from the dock (the menu island) instead of a floating bubble. The dock asks with a
 * "cream:team-chat-toggle" event; this tells it whether chat is open and how many messages are unread.
 */
function TeamChatBridge({ open, unread, onToggle }: { open: boolean; unread: number; onToggle: () => void }) {
  const toggleRef = useRef(onToggle);
  useEffect(() => {
    toggleRef.current = onToggle;
  });
  useEffect(() => {
    const onEvent = () => toggleRef.current();
    window.addEventListener("cream:team-chat-toggle", onEvent);
    return () => window.removeEventListener("cream:team-chat-toggle", onEvent);
  }, []);
  useEffect(() => {
    const state = { open, unread };
    (window as unknown as { __creamTeamChat?: typeof state }).__creamTeamChat = state;
    window.dispatchEvent(new CustomEvent("cream:team-chat-state", { detail: state }));
  }, [open, unread]);
  return null;
}
