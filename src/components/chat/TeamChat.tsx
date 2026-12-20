"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";

/* Team Chat: WhatsApp-style messaging between staff, one-to-one or in groups (tables team_chat_*). */

type Person = { id: string; name: string; avatar: string | null; title: string | null; active: boolean };
type Conversation = {
  id: string;
  is_group: boolean;
  name: string | null;
  last_message_at: string;
  last_message_preview: string | null;
  last_message_sender: string | null;
};
type Member = { conversation_id: string; user_id: string; last_read_at: string };
type Message = { id: string; conversation_id: string; sender_id: string; body: string; created_at: string; pending?: boolean };
type View = { kind: "list" } | { kind: "chat"; id: string } | { kind: "new" } | { kind: "group" };

const HIDDEN_ROUTES = ["/roca", "/login", "/sign", "/social-media/view", "/seo/view", "/email-whatsapp/view", "/timeline", "/strategy", "/reports", "/public", "/project-completion", "/elitestory", "/forms"];

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0]?.toUpperCase())
      .join("") || "?"
  );
}

function Avatar({ name, url, group = false, online = false, size = "h-10 w-10 text-sm" }: { name: string; url?: string | null; group?: boolean; online?: boolean; size?: string }) {
  return (
    <span className="relative shrink-0">
      <span className={`flex items-center justify-center overflow-hidden rounded-full font-semibold text-white ${group ? "bg-brand-brown" : "bg-brand-olive"} ${size}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : group ? <GroupIcon /> : initials(name)}
      </span>
      {online && <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white" style={{ background: "#25D366" }} aria-label="Online" />}
    </span>
  );
}

function GroupIcon() {
  return (
    <svg className="h-1/2 w-1/2" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

/* Notification chime: two soft notes made in the browser (no sound file). Browsers only allow sound after
   the person has clicked or typed on the page, so the audio is unlocked on the first interaction. */
let audioContext: AudioContext | null = null;

function unlockAudio() {
  if (typeof window === "undefined") return;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return;
  audioContext ??= new Ctor();
  if (audioContext.state === "suspended") void audioContext.resume();
}

function playChime() {
  const context = audioContext;
  if (!context || context.state !== "running") return;
  const start = context.currentTime;
  [
    { frequency: 880, at: 0 },
    { frequency: 1318.5, at: 0.12 },
  ].forEach(({ frequency, at }) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, start + at);
    gain.gain.exponentialRampToValueAtTime(0.18, start + at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + at + 0.35);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start + at);
    oscillator.stop(start + at + 0.4);
  });
}

/** Online if Cream was open in the last two and a half minutes (it checks in every minute). */
const ONLINE_MS = 150000;

function presenceLabel(lastSeen: string | undefined, now: number) {
  if (!lastSeen) return "";
  const seen = new Date(lastSeen);
  if (now - seen.getTime() < ONLINE_MS) return "online";
  const time = seen.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const today = new Date(now);
  const yesterday = new Date(now);
  yesterday.setDate(today.getDate() - 1);
  if (seen.toDateString() === today.toDateString()) return `last seen today at ${time}`;
  if (seen.toDateString() === yesterday.toDateString()) return `last seen yesterday at ${time}`;
  return `last seen ${seen.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} at ${time}`;
}

function dayKey(value: string) {
  const date = new Date(value);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function listTime(value: string) {
  const date = new Date(value);
  const now = new Date();
  if (dayKey(value) === dayKey(now.toISOString())) return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (dayKey(value) === dayKey(yesterday.toISOString())) return "Yesterday";
  if (now.getTime() - date.getTime() < 6 * 86400000) return date.toLocaleDateString("en-GB", { weekday: "short" });
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function dayLabel(value: string) {
  const now = new Date();
  if (dayKey(value) === dayKey(now.toISOString())) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (dayKey(value) === dayKey(yesterday.toISOString())) return "Yesterday";
  return new Date(value).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

function Ticks({ read, pending }: { read: boolean; pending?: boolean }) {
  if (pending) {
    return (
      <svg className="h-3.5 w-3.5 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-label="Sending">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </svg>
    );
  }
  // Two ticks once sent: grey until everyone has read it, then blue.
  return (
    <svg className="h-4 w-4" style={{ color: read ? "#34B7F1" : "#94A3B8" }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-label={read ? "Read" : "Sent"}>
      <path d="m2 13 4 4L16 7" />
      <path d="m10 15 2 2L22 7" />
    </svg>
  );
}

export default function TeamChat() {
  const pathname = usePathname();
  const hidden = HIDDEN_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));

  const [me, setMe] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>({ kind: "list" });
  const [people, setPeople] = useState<Record<string, Person>>({});
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [messages, setMessages] = useState<Record<string, Message[]>>({});
  const [loaded, setLoaded] = useState(false);
  const [presence, setPresence] = useState<Record<string, string>>({});
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);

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
  useEffect(() => {
    viewRef.current = view;
    openRef.current = open;
  }, [view, open]);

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

  // Who I am, the staff list and my chats.
  useEffect(() => {
    if (hidden) return;
    let alive = true;
    void (async () => {
      const { data } = await supabaseClient.auth.getUser();
      if (!alive || !data.user) return;
      setMe(data.user.id);
      const { data: users } = await supabaseClient.from("users").select("id, full_name, email, avatar_url, job_title, designation, is_active");
      if (!alive) return;
      const map: Record<string, Person> = {};
      ((users ?? []) as { id: string; full_name: string | null; email: string | null; avatar_url: string | null; job_title: string | null; designation: string | null; is_active: boolean | null }[]).forEach((user) => {
        map[user.id] = { id: user.id, name: user.full_name || user.email || "Unknown", avatar: user.avatar_url, title: user.job_title || user.designation, active: user.is_active !== false };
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
      void supabaseClient.from("team_chat_presence").upsert({ user_id: me, last_seen_at: at });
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
      const now = new Date().toISOString();
      setUnread((current) => ({ ...current, [conversationId]: 0 }));
      setMembers((current) => current.map((member) => (member.conversation_id === conversationId && member.user_id === me ? { ...member, last_read_at: now } : member)));
      await supabaseClient.from("team_chat_members").update({ last_read_at: now }).eq("conversation_id", conversationId).eq("user_id", me);
    },
    [me],
  );

  // Live: new messages, read receipts and renamed groups.
  useEffect(() => {
    if (!me || hidden) return;
    const channel = supabaseClient
      .channel(`team-chat-${me}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "team_chat_messages" }, (payload) => {
        const message = payload.new as Message;
        setMessages((current) => {
          const list = current[message.conversation_id];
          if (!list) return current;
          if (list.some((item) => item.id === message.id)) return current;
          return { ...current, [message.conversation_id]: [...list.filter((item) => !(item.pending && item.body === message.body && item.sender_id === message.sender_id)), message] };
        });
        let known = false;
        setConversations((current) => {
          known = current.some((item) => item.id === message.conversation_id);
          if (!known) return current;
          const updated = current.map((item) =>
            item.id === message.conversation_id ? { ...item, last_message_at: message.created_at, last_message_preview: message.body.slice(0, 140), last_message_sender: message.sender_id } : item,
          );
          return updated.sort((a, b) => b.last_message_at.localeCompare(a.last_message_at));
        });
        if (!known) void loadList();
        if (message.sender_id === me) return;
        const current = viewRef.current;
        const looking = openRef.current && current.kind === "chat" && current.id === message.conversation_id && document.visibilityState === "visible";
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
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "team_chat_members" }, (payload) => {
        const row = payload.new as Member;
        setMembers((current) => current.map((member) => (member.conversation_id === row.conversation_id && member.user_id === row.user_id ? { ...member, last_read_at: row.last_read_at } : member)));
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "team_chat_members" }, () => void loadList())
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
  }, [me, hidden, loadList, markRead]);

  const totalUnread = Object.values(unread).reduce((sum, value) => sum + (value || 0), 0);

  const membersOf = useCallback((conversationId: string) => members.filter((member) => member.conversation_id === conversationId), [members]);

  const chatTitle = useCallback(
    (conversation: Conversation) => {
      if (conversation.is_group) return conversation.name || "Group";
      const other = membersOf(conversation.id).find((member) => member.user_id !== me);
      return (other && people[other.user_id]?.name) || "Unknown";
    },
    [membersOf, me, people],
  );

  const otherId = useCallback(
    (conversation: Conversation) => (conversation.is_group ? null : membersOf(conversation.id).find((member) => member.user_id !== me)?.user_id ?? null),
    [membersOf, me],
  );
  const isOnline = (userId: string | null) => !!userId && !!presence[userId] && now - new Date(presence[userId]).getTime() < ONLINE_MS;

  const chatAvatar = useCallback(
    (conversation: Conversation) => {
      if (conversation.is_group) return null;
      const other = membersOf(conversation.id).find((member) => member.user_id !== me);
      return (other && people[other.user_id]?.avatar) || null;
    },
    [membersOf, me, people],
  );

  async function openChat(id: string) {
    setView({ kind: "chat", id });
    if (!messages[id]) {
      const { data } = await supabaseClient.from("team_chat_messages").select("id, conversation_id, sender_id, body, created_at").eq("conversation_id", id).order("created_at", { ascending: false }).limit(200);
      setMessages((current) => ({ ...current, [id]: ((data ?? []) as Message[]).reverse() }));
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

  async function send(conversationId: string, body: string) {
    if (!me) return;
    const text = body.trim();
    if (!text) return;
    const temp: Message = { id: `pending-${Date.now()}`, conversation_id: conversationId, sender_id: me, body: text, created_at: new Date().toISOString(), pending: true };
    setMessages((current) => ({ ...current, [conversationId]: [...(current[conversationId] ?? []), temp] }));
    const { data, error: insertError } = await supabaseClient.from("team_chat_messages").insert({ conversation_id: conversationId, body: text }).select("id, conversation_id, sender_id, body, created_at").single();
    if (insertError || !data) {
      setMessages((current) => ({ ...current, [conversationId]: (current[conversationId] ?? []).filter((item) => item.id !== temp.id) }));
      setError("Couldn't send. Check your connection and try again.");
      return;
    }
    const saved = data as Message;
    setMessages((current) => {
      const list = (current[conversationId] ?? []).filter((item) => item.id !== temp.id && item.id !== saved.id);
      return { ...current, [conversationId]: [...list, saved] };
    });
    setConversations((current) =>
      current
        .map((item) => (item.id === conversationId ? { ...item, last_message_at: saved.created_at, last_message_preview: text.slice(0, 140), last_message_sender: me } : item))
        .sort((a, b) => b.last_message_at.localeCompare(a.last_message_at)),
    );
  }

  if (hidden || !me) return null;

  const current = view.kind === "chat" ? conversations.find((item) => item.id === view.id) ?? null : null;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen((value) => !value);
          if (!open && view.kind === "chat") void markRead(view.id);
        }}
        aria-label={open ? "Close team chat" : `Open team chat${totalUnread ? `, ${totalUnread} unread` : ""}`}
        className="fixed bottom-4 right-4 z-[70] flex h-12 w-12 items-center justify-center rounded-full bg-brand-olive text-white shadow-lg transition-transform hover:scale-105 sm:bottom-6 sm:right-6 sm:h-14 sm:w-14"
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
          className="fixed inset-x-2 bottom-20 top-20 z-[70] flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:inset-x-auto sm:bottom-24 sm:right-6 sm:top-auto sm:h-[min(620px,calc(100dvh-11rem))] sm:w-[400px]"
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
            />
          )}
          {view.kind === "new" && (
            <NewChat
              me={me}
              people={people}
              onBack={() => setView({ kind: "list" })}
              onPick={(id) => void startDirect(id)}
              onGroup={() => setView({ kind: "group" })}
            />
          )}
          {view.kind === "group" && <NewGroup me={me} people={people} onBack={() => setView({ kind: "new" })} onCreate={(name, ids) => void createGroup(name, ids)} />}
          {view.kind === "chat" && current && (
            <ChatThread
              conversation={current}
              me={me}
              people={people}
              members={membersOf(current.id)}
              messages={messages[current.id]}
              title={chatTitle(current)}
              avatar={chatAvatar(current)}
              status={current.is_group ? "" : presenceLabel(presence[otherId(current) ?? ""], now)}
              onBack={() => {
                setView({ kind: "list" });
                void loadList();
              }}
              onSend={(body) => void send(current.id, body)}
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
  return <div className="flex items-center gap-3 bg-brand-olive px-4 py-3 text-white">{children}</div>;
}

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="Back" className="-ml-1 rounded-full p-1.5 hover:bg-white/15">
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
}) {
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const visible = conversations.filter((conversation) => !term || title(conversation).toLowerCase().includes(term) || (conversation.last_message_preview ?? "").toLowerCase().includes(term));

  return (
    <>
      <PanelHeader>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Team chat</p>
          <p className="text-xs text-white/75">Message anyone at Mutant Media</p>
        </div>
        <button type="button" onClick={onNew} aria-label="New chat" title="New chat" className="rounded-full p-2 hover:bg-white/15">
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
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
          <p className="text-xs text-white/75">{selected.length ? `${selected.length} selected` : "Add people"}</p>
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

function ChatThread({
  conversation,
  me,
  people,
  members,
  messages,
  title,
  avatar,
  status,
  onBack,
  onSend,
}: {
  conversation: Conversation;
  me: string;
  people: Record<string, Person>;
  members: Member[];
  messages: Message[] | undefined;
  title: string;
  avatar: string | null;
  /** One-to-one chats: "online" or "last seen …". */
  status: string;
  onBack: () => void;
  onSend: (body: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const others = members.filter((member) => member.user_id !== me);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages?.length]);

  useEffect(() => {
    inputRef.current?.focus();
  }, [conversation.id]);

  // Read by everyone else once each of them has read up to it.
  const readThrough = useMemo(() => (others.length ? others.map((member) => member.last_read_at).sort()[0] : null), [others]);

  const subtitle = conversation.is_group
    ? members
        .map((member) => (member.user_id === me ? "You" : people[member.user_id]?.name.split(" ")[0] ?? "Someone"))
        .sort((a, b) => (a === "You" ? 1 : b === "You" ? -1 : a.localeCompare(b)))
        .join(", ")
    : status || (others[0] && people[others[0].user_id]?.title) || "";

  function submit() {
    const text = draft.trim();
    if (!text) return;
    onSend(text);
    setDraft("");
    if (inputRef.current) inputRef.current.style.height = "auto";
  }

  return (
    <>
      <PanelHeader>
        <BackButton onClick={onBack} />
        <Avatar name={title} url={avatar} group={conversation.is_group} size="h-9 w-9 text-xs" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{title}</p>
          {subtitle && <p className="truncate text-xs text-white/75">{subtitle}</p>}
        </div>
      </PanelHeader>

      <div className="flex-1 overflow-y-auto bg-[#f4efe6] px-3 py-3">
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
            return (
              <div key={message.id}>
                {newDay && (
                  <div className="my-3 flex justify-center">
                    <span className="rounded-lg bg-white/90 px-3 py-1 text-[11px] font-medium text-slate-600 shadow-sm">{dayLabel(message.created_at)}</span>
                  </div>
                )}
                <div className={`flex ${mine ? "justify-end" : "justify-start"} ${firstOfRun ? "mt-2" : "mt-0.5"}`}>
                  <div
                    className={`relative max-w-[80%] rounded-lg px-2.5 pb-1 pt-1.5 text-sm shadow-sm ${mine ? "bg-[#e3ecc9] text-slate-900" : "bg-white text-slate-900"} ${
                      firstOfRun ? (mine ? "rounded-tr-none" : "rounded-tl-none") : ""
                    }`}
                  >
                    {conversation.is_group && !mine && firstOfRun && <p className="mb-0.5 text-xs font-semibold text-brand-olive">{people[message.sender_id]?.name ?? "Someone"}</p>}
                    <p className="whitespace-pre-wrap break-words">
                      {message.body}
                      <span className="invisible ml-2 inline-block w-14" aria-hidden />
                    </p>
                    <span className="absolute bottom-1 right-2 flex items-center gap-0.5 text-[10px] text-slate-500">
                      {new Date(message.created_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                      {mine && <Ticks read={read} pending={message.pending} />}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        className="flex items-end gap-2 border-t border-slate-200 bg-white p-2"
      >
        <textarea
          ref={inputRef}
          value={draft}
          rows={1}
          onChange={(event) => {
            setDraft(event.target.value);
            event.target.style.height = "auto";
            event.target.style.height = `${Math.min(event.target.scrollHeight, 120)}px`;
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              submit();
            }
          }}
          placeholder="Type a message"
          className="max-h-[120px] min-h-[40px] flex-1 resize-none rounded-2xl border-0 bg-slate-100 px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-olive/40"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          aria-label="Send"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-olive text-white hover:opacity-90 disabled:opacity-40"
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="m22 2-7 20-4-9-9-4Z" />
            <path d="M22 2 11 13" />
          </svg>
        </button>
      </form>
    </>
  );
}
