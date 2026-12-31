"use client";

import { useEffect, useMemo, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import { Avatar, ICONS, Icon, ONLINE_MS, formatBytes, presenceLabel, type Attachment, type Conversation, type Member, type Message, type Person } from "./chatUtils";

type DirectoryEntry = {
  id: string;
  username: string | null;
  full_name: string | null;
  job_title: string | null;
  email: string | null;
  mobile: string | null;
  linkedin_url: string | null;
  avatar_url: string | null;
};

const DIRECTORY_FIELDS = "id, username, full_name, job_title, email, mobile, linkedin_url, avatar_url";

function digits(value: string) {
  return value.replace(/\D/g, "");
}

function Section({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="bg-white px-4 py-3">
      {title && <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</p>}
      {children}
    </section>
  );
}

function Row({ icon, label, value, href, external }: { icon: string[]; label: string; value: string; href?: string; external?: boolean }) {
  const inner = (
    <>
      <span className="mt-0.5 text-brand-olive">
        <Icon d={icon} className="h-4 w-4" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm text-slate-900">{value}</span>
        <span className="block text-xs text-slate-500">{label}</span>
      </span>
    </>
  );
  return href ? (
    <a href={href} target={external ? "_blank" : undefined} rel={external ? "noopener noreferrer" : undefined} className="flex items-start gap-3 rounded-lg px-1 py-2 hover:bg-slate-50">
      {inner}
    </a>
  ) : (
    <div className="flex items-start gap-3 px-1 py-2">{inner}</div>
  );
}

/** Contact info (a person, from the Directory) or Group info, opened from a chat's header. */
export default function ChatInfo({
  conversation,
  personId,
  me,
  people,
  members,
  messages,
  presence,
  now,
  urlFor,
  onBack,
  onMessage,
  onOpenPerson,
  onChanged,
  onLeft,
}: {
  conversation: Conversation;
  /** Set to show one person (a one-to-one chat, or a member tapped in group info). */
  personId: string | null;
  me: string;
  people: Record<string, Person>;
  members: Member[];
  messages: Message[] | undefined;
  presence: Record<string, string>;
  now: number;
  urlFor: (path: string) => string | undefined;
  onBack: () => void;
  onMessage: (userId: string) => void;
  onOpenPerson: (userId: string) => void;
  onChanged: () => void;
  onLeft: () => void;
}) {
  const [entry, setEntry] = useState<DirectoryEntry | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(conversation.name ?? "");
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!personId) return;
    let alive = true;
    void supabaseClient
      .from("users")
      .select(DIRECTORY_FIELDS)
      .eq("id", personId)
      .maybeSingle()
      .then(({ data }) => {
        if (alive) setEntry((data as DirectoryEntry | null) ?? null);
      });
    return () => {
      alive = false;
    };
  }, [personId]);

  const media = useMemo(() => {
    const items: (Attachment & { at: string })[] = [];
    (messages ?? []).forEach((message) => {
      if (message.deleted_at) return;
      message.attachments.forEach((attachment) => items.push({ ...attachment, at: message.created_at }));
    });
    return items.reverse();
  }, [messages]);

  const photos = media.filter((item) => item.kind === "image" || item.kind === "video");
  const docs = media.filter((item) => item.kind === "file");

  const sharedMedia = (photos.length > 0 || docs.length > 0) && (
    <Section title={`Media and docs (${photos.length + docs.length})`}>
      {photos.length > 0 && (
        <div className="grid grid-cols-4 gap-1">
          {photos.slice(0, 12).map((item) => {
            const url = urlFor(item.path);
            return (
              <a key={item.path} href={url} target="_blank" rel="noopener noreferrer" className="aspect-square overflow-hidden rounded-md bg-slate-100">
                {url && item.kind === "image" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={url} alt={item.name} className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full items-center justify-center text-[10px] text-slate-500">Video</span>
                )}
              </a>
            );
          })}
        </div>
      )}
      {docs.slice(0, 6).map((item) => (
        <a key={item.path} href={urlFor(item.path)} target="_blank" rel="noopener noreferrer" className="mt-1 flex items-center gap-2 rounded-lg px-1 py-1.5 text-sm hover:bg-slate-50">
          <Icon d={ICONS.file} className="h-4 w-4 text-brand-olive" />
          <span className="min-w-0 flex-1 truncate text-slate-800">{item.name}</span>
          <span className="text-xs text-slate-400">{formatBytes(item.size)}</span>
        </a>
      ))}
    </Section>
  );

  async function rename() {
    const value = name.trim();
    if (!value) return;
    setBusy(true);
    const { error: updateError } = await supabaseClient.from("team_chat_conversations").update({ name: value }).eq("id", conversation.id);
    setBusy(false);
    if (updateError) setError(updateError.message);
    else {
      setRenaming(false);
      onChanged();
    }
  }

  async function addPeople() {
    if (!picked.length) return;
    setBusy(true);
    const { error: rpcError } = await supabaseClient.rpc("team_chat_add_members", { cid: conversation.id, member_ids: picked });
    setBusy(false);
    if (rpcError) setError(rpcError.message);
    else {
      setAdding(false);
      setPicked([]);
      onChanged();
    }
  }

  async function leave() {
    if (!window.confirm(`Leave "${conversation.name ?? "this group"}"? You won't get its messages any more.`)) return;
    setBusy(true);
    const { error: rpcError } = await supabaseClient.rpc("team_chat_leave", { cid: conversation.id });
    setBusy(false);
    if (rpcError) setError(rpcError.message);
    else onLeft();
  }

  const header = (title: string) => (
    <div className="flex items-center gap-3 border-b border-[#ECEAE4] bg-white px-4 py-3 text-[#111111]">
      <button type="button" onClick={onBack} aria-label="Back" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F4F3EF] text-[#111111] hover:bg-[#ECEAE4]">
        <Icon d={ICONS.back} />
      </button>
      <p className="font-semibold">{title}</p>
    </div>
  );

  // One person (Directory details).
  if (personId) {
    const person = people[personId];
    const displayName = entry?.full_name || person?.name || "Unknown";
    const status = presenceLabel(presence[personId], now);
    return (
      <>
        {header("Contact info")}
        <div className="flex-1 space-y-2 overflow-y-auto bg-slate-100">
          <Section>
            <div className="flex flex-col items-center py-2 text-center">
              <Avatar name={displayName} url={entry?.avatar_url ?? person?.avatar} size="h-24 w-24 text-2xl" />
              <p className="mt-3 text-lg font-semibold text-slate-900">{displayName}</p>
              {(entry?.job_title || person?.title) && <p className="text-sm text-slate-600">{entry?.job_title || person?.title}</p>}
              {status && <p className={`mt-0.5 text-xs ${status === "online" ? "font-semibold text-emerald-600" : "text-slate-500"}`}>{status}</p>}
              {personId !== me && conversation.is_group && (
                <button type="button" onClick={() => onMessage(personId)} className="mt-3 rounded-full bg-brand-olive px-4 py-1.5 text-sm font-semibold text-white hover:opacity-90">
                  Message
                </button>
              )}
            </div>
          </Section>
          <Section title="Directory">
            {!entry ? (
              <p className="py-2 text-sm text-slate-500">Loading…</p>
            ) : (
              <>
                {entry.email && <Row icon={ICONS.mail} label="Email" value={entry.email} href={`mailto:${entry.email}`} />}
                {entry.mobile && <Row icon={ICONS.phone} label="Mobile" value={entry.mobile} href={`tel:${entry.mobile.replace(/[^\d+]/g, "")}`} />}
                {entry.mobile && digits(entry.mobile) && <Row icon={ICONS.phone} label="WhatsApp" value="Message on WhatsApp" href={`https://wa.me/${digits(entry.mobile)}`} external />}
                {entry.linkedin_url && <Row icon={ICONS.link} label="LinkedIn" value={entry.linkedin_url.replace(/^https?:\/\/(www\.)?/, "")} href={entry.linkedin_url} external />}
                {entry.username && <Row icon={ICONS.link} label="Username" value={`@${entry.username}`} />}
                {!entry.email && !entry.mobile && !entry.linkedin_url && <p className="py-2 text-sm text-slate-500">No Directory details yet.</p>}
              </>
            )}
          </Section>
          {!conversation.is_group && sharedMedia}
        </div>
      </>
    );
  }

  // Group info.
  const term = search.trim().toLowerCase();
  const memberIds = new Set(members.map((member) => member.user_id));
  const candidates = Object.values(people)
    .filter((person) => person.active && !memberIds.has(person.id) && (!term || person.name.toLowerCase().includes(term)))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      {header("Group info")}
      <div className="flex-1 space-y-2 overflow-y-auto bg-slate-100">
        <Section>
          <div className="flex flex-col items-center py-2 text-center">
            <Avatar name={conversation.name ?? "Group"} group size="h-24 w-24 text-2xl" />
            {renaming ? (
              <div className="mt-3 flex w-full gap-2">
                <input
                  autoFocus
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={80}
                  className="h-9 flex-1 rounded-lg border border-slate-300 px-3 text-sm focus:border-brand-olive focus:outline-none"
                />
                <button type="button" onClick={() => void rename()} disabled={busy} className="rounded-full bg-brand-olive px-3 text-sm font-semibold text-white disabled:opacity-50">
                  Save
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => setRenaming(true)} className="mt-3 inline-flex items-center gap-1.5 text-lg font-semibold text-slate-900 hover:text-brand-olive" title="Rename group">
                {conversation.name}
                <Icon d={ICONS.edit} className="h-4 w-4 text-slate-400" />
              </button>
            )}
            <p className="text-sm text-slate-500">Group · {members.length} members</p>
          </div>
        </Section>
        {sharedMedia}
        <Section title={`${members.length} members`}>
          <button type="button" onClick={() => setAdding((value) => !value)} className="flex w-full items-center gap-3 rounded-lg px-1 py-2 text-left hover:bg-slate-50">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-olive text-white">
              <Icon d={ICONS.userPlus} className="h-4 w-4" />
            </span>
            <span className="text-sm font-medium text-slate-900">Add people</span>
          </button>
          {adding && (
            <div className="mb-2 rounded-lg border border-slate-200 p-2">
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search people"
                className="mb-1 h-8 w-full rounded-full bg-slate-100 px-3 text-sm focus:outline-none"
              />
              <div className="max-h-40 overflow-y-auto">
                {candidates.map((person) => (
                  <label key={person.id} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm hover:bg-slate-50">
                    <input type="checkbox" checked={picked.includes(person.id)} onChange={() => setPicked((current) => (current.includes(person.id) ? current.filter((id) => id !== person.id) : [...current, person.id]))} />
                    <Avatar name={person.name} url={person.avatar} size="h-6 w-6 text-[9px]" />
                    <span className="truncate">{person.name}</span>
                  </label>
                ))}
                {!candidates.length && <p className="py-2 text-center text-xs text-slate-500">Everyone is already here.</p>}
              </div>
              <button type="button" onClick={() => void addPeople()} disabled={!picked.length || busy} className="mt-2 h-8 w-full rounded-full bg-brand-olive text-sm font-semibold text-white disabled:opacity-40">
                Add {picked.length || ""}
              </button>
            </div>
          )}
          {members
            .slice()
            .sort((a, b) => (a.user_id === me ? -1 : b.user_id === me ? 1 : (people[a.user_id]?.name ?? "").localeCompare(people[b.user_id]?.name ?? "")))
            .map((member) => {
              const person = people[member.user_id];
              const online = !!presence[member.user_id] && now - new Date(presence[member.user_id]).getTime() < ONLINE_MS;
              return (
                <button key={member.user_id} type="button" onClick={() => onOpenPerson(member.user_id)} className="flex w-full items-center gap-3 rounded-lg px-1 py-2 text-left hover:bg-slate-50">
                  <Avatar name={person?.name ?? "?"} url={person?.avatar} online={online} size="h-9 w-9 text-xs" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-900">{member.user_id === me ? "You" : person?.name ?? "Unknown"}</span>
                    {person?.title && <span className="block truncate text-xs text-slate-500">{person.title}</span>}
                  </span>
                </button>
              );
            })}
        </Section>
        <Section>
          <button type="button" onClick={() => void leave()} disabled={busy} className="flex w-full items-center gap-3 rounded-lg px-1 py-2 text-left text-sm font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50">
            <Icon d={ICONS.logout} className="h-4 w-4" />
            Leave group
          </button>
        </Section>
        {error && <p className="px-4 pb-3 text-xs text-rose-600">{error}</p>}
      </div>
    </>
  );
}
