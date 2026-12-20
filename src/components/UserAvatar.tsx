"use client";

import { useEffect, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";

type AvatarMap = Record<string, string | null>;

let cache: Promise<AvatarMap> | null = null;

/** Profile pictures of every user, by id (loaded once per page). */
export function useUserAvatars() {
  const [avatars, setAvatars] = useState<AvatarMap>({});
  useEffect(() => {
    let alive = true;
    cache ??= Promise.resolve(
      supabaseClient
        .from("users")
        .select("id, avatar_url")
        .then(({ data }) =>
          Object.fromEntries(
            ((data ?? []) as { id: string; avatar_url: string | null }[]).map(
              (user) => [user.id, user.avatar_url],
            ),
          ),
        ),
    );
    void cache.then((map) => {
      if (alive) setAvatars(map);
    });
    return () => {
      alive = false;
    };
  }, []);
  return avatars;
}

/** Small round profile picture, or initials when there is none. */
export default function UserAvatar({
  name,
  url,
  size = "h-5 w-5 text-[9px]",
}: {
  name: string | null | undefined;
  url?: string | null;
  size?: string;
}) {
  const initials = (name || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-olive align-middle font-semibold text-white ${size}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? (
        <img src={url} alt="" className="h-full w-full object-cover" />
      ) : (
        initials || "?"
      )}
    </span>
  );
}
