"use client";

import jsQR from "jsqr";
import { useEffect, useRef, useState } from "react";
import { buttonClass } from "@/components/ui/button";
import { checkInAction, type ScanResult } from "@/modules/events/actions";

type Log = ScanResult & { at: string };

// Camera QR scanner for organizers. Needs HTTPS (or localhost) for camera access.
export function QrScanner({ eventId }: { eventId: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const busyRef = useRef(false);
  const lastRef = useRef<{ text: string; at: number }>({ text: "", at: 0 });
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logs, setLogs] = useState<Log[]>([]);
  const [manual, setManual] = useState("");

  async function submit(text: string) {
    busyRef.current = true;
    const result = await checkInAction(eventId, text);
    setLogs((cur) => [{ ...result, at: new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Dhaka" }) }, ...cur].slice(0, 20));
    busyRef.current = false;
  }

  useEffect(() => {
    if (!running) return;
    let stream: MediaStream | null = null;
    let frame = 0;
    let stopped = false;

    const tick = () => {
      if (stopped) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA && !busyRef.current) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" });
          const now = Date.now();
          // Ignore the same code seen again within 4 seconds.
          if (code?.data && (code.data !== lastRef.current.text || now - lastRef.current.at > 4000)) {
            lastRef.current = { text: code.data, at: now };
            void submit(code.data);
          }
        }
      }
      frame = requestAnimationFrame(tick);
    };

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" }, audio: false })
      .then((s) => {
        stream = s;
        if (videoRef.current) {
          videoRef.current.srcObject = s;
          void videoRef.current.play();
        }
        frame = requestAnimationFrame(tick);
      })
      .catch(() => {
        setError("Camera not available. Allow camera access, use HTTPS, or type the code below.");
        setRunning(false);
      });

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((t) => t.stop());
    };
    // submit is stable enough for this effect; restarting the camera on every render is not wanted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, eventId]);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-3">
        <div className="overflow-hidden rounded-[var(--radius-lg)] border border-border bg-black">
          <video ref={videoRef} muted playsInline className="aspect-square w-full object-cover" aria-label="Camera preview" />
          <canvas ref={canvasRef} className="hidden" />
        </div>
        <button type="button" onClick={() => { setError(null); setRunning((r) => !r); }} className={buttonClass(running ? "secondary" : "primary")}>
          {running ? "Stop camera" : "Start camera"}
        </button>
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (manual.trim()) void submit(manual.trim());
            setManual("");
          }}
          className="flex gap-2"
        >
          <label htmlFor="manual-code" className="sr-only">Code from the student&apos;s screen</label>
          <input id="manual-code" value={manual} onChange={(e) => setManual(e.target.value)} placeholder="Or paste the code text" className="flex-1 rounded-[var(--radius-md)] border border-border px-3 py-2 text-sm" />
          <button type="submit" className={buttonClass("secondary")}>Check in</button>
        </form>
      </div>
      <div>
        <h2 className="mb-2 font-semibold">Scan results</h2>
        {logs.length === 0 ? <p className="text-sm text-muted-foreground">No scans yet.</p> : (
          <ul className="space-y-2" aria-live="polite">
            {logs.map((log, i) => (
              <li key={`${log.at}-${i}`} className={`rounded-[var(--radius-md)] px-3 py-2 text-sm ${log.ok ? "bg-success-soft text-success" : "bg-warning-soft text-warning"}`}>
                <span className="font-medium">{log.at}</span> · {log.message}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
