"use client";

import Image from "next/image";
import { useRef } from "react";

import { useBoardImage } from "@/lib/api";

/** A pasted picture. The one who pasted it sees their own copy; everyone else loads it from storage. */
export function BoardImage({ boardId, shapeId, preview }: { boardId: string; shapeId: string; preview?: string }) {
  const link = useBoardImage(boardId, shapeId, !preview);
  const lastRetry = useRef(0);
  const src = preview ?? link.data?.url;
  if (!src) return <span className="block size-full bg-secondary" />;
  return (
    <Image
      src={src}
      alt=""
      fill
      unoptimized
      draggable={false}
      className="object-contain"
      // A link lasts an hour. Get a new one, once a minute at most.
      onError={() => {
        if (preview || Date.now() - lastRetry.current < 60_000) return;
        lastRetry.current = Date.now();
        void link.refetch();
      }}
    />
  );
}
