"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { useUploads } from "@/components/shell/UploadProvider";

// MP4 audio where the browser can record it (Safari, recent Chrome), otherwise audio-only WebM.
const FORMATS = [
  { mime: "audio/mp4", extension: "m4a" },
  { mime: "audio/webm", extension: "weba" },
];

function fileName(extension: string, prefix: string): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `${prefix}-${stamp}.${extension}`;
}

/**
 * Records audio in the room and opens the shared upload form when recording stops.
 * Returns the state, the seconds recorded, and a toggle that starts or stops recording.
 */
export function useRecorder(prefix = "recording") {
  const { addFiles } = useUploads();
  const recorder = useRef<MediaRecorder | null>(null);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!recording) return;
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 500);
    return () => clearInterval(timer);
  }, [recording]);

  // Leaving the page stops the microphone.
  useEffect(
    () => () => {
      const current = recorder.current;
      if (current && current.state !== "inactive") {
        current.ondataavailable = null;
        current.onstop = null;
        current.stop();
        current.stream.getTracks().forEach((track) => track.stop());
      }
    },
    [],
  );

  const start = useCallback(async () => {
    const format = FORMATS.find((f) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(f.mime));
    if (!format || !navigator.mediaDevices?.getUserMedia) {
      toast.error("This browser can't record audio. Upload a recording instead.");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      toast.error("Ryze needs microphone access to record. Allow it in your browser and try again.");
      return;
    }
    const chunks: Blob[] = [];
    const next = new MediaRecorder(stream, { mimeType: format.mime });
    next.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    next.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      setRecording(false);
      recorder.current = null;
      if (chunks.length === 0) return;
      const file = new File(chunks, fileName(format.extension, prefix), { type: format.mime });
      addFiles([file]);
    };
    recorder.current = next;
    next.start(1000);
    setSeconds(0);
    setRecording(true);
  }, [addFiles, prefix]);

  const toggle = useCallback(() => {
    if (recorder.current) recorder.current.stop();
    else void start();
  }, [start]);

  return { recording, seconds, toggle };
}

export function formatDuration(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
