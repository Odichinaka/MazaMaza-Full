"use client";

import { ArrowLeft, ArrowRight, CircleCheck, LoaderCircle, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { advance, brightness, loadFaceDetector, newCheck, ovalCrop, readFrame, type LiveCheck, type Reading } from "@/lib/face";
import { useStore } from "@/lib/store";

type Phase = "starting" | "straight" | "turn" | "blocked" | "failed" | "done";

const HINT: Record<Phase, string> = {
  starting: "Getting the camera ready…",
  straight: "Fit your face in the oval and look straight ahead.",
  turn: "Good. Now slowly turn your head to one side.",
  blocked: "We couldn't open your camera. Allow the camera for this site in your browser, then try again.",
  failed: "The selfie check didn't load. Check your connection and try again.",
  done: "That's your selfie check done. Thanks for keeping Maza-Maza safe.",
};
const FIX: Record<Exclude<Reading["see"], "face">, string> = {
  nobody: "We can't see a face. Hold your phone in front of you.",
  many: "We can see more than one face. It should be just you.",
  far: "Move closer.",
  close: "Move back a little.",
  aside: "Move your face to the middle of the oval.",
};
const TOO_DARK = "It's too dark to see you. Find more light, and check nothing covers the camera.";

/** How often a frame is checked, and how long a tip has to hold before it shows, so tips don't flicker. */
const EVERY_MS = 100;
const TIP_AFTER_MS = 500;

/**
 * The selfie check: the front camera in an oval, looking for one live face that looks straight ahead and then turns.
 * There's no shutter and no upload, so an object, a dark picture or a photo of someone can't pass. The picture stays
 * on this screen and is never saved or sent (see lib/face.ts).
 */
export function SelfieCamera({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const markFaceChecked = useStore((s) => s.markFaceChecked);
  const video = useRef<HTMLVideoElement>(null);
  const [phase, setPhase] = useState<Phase>("starting");
  const [tip, setTip] = useState("");
  const [shot, setShot] = useState("");
  const [attempt, setAttempt] = useState(0);

  // The camera runs only until the check passes; that, or leaving the page, switches it off.
  useEffect(() => {
    if (shot) return;
    let over = false;
    let timer = 0;
    let stream: MediaStream | null = null;
    const stop = () => {
      over = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
    const fail = (p: Phase) => {
      if (over) return;
      stop();
      setPhase(p);
    };

    const camera = navigator.mediaDevices?.getUserMedia
      ? navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 720 }, height: { ideal: 960 } }, audio: false })
      : Promise.reject(new Error("No camera"));
    const opened = camera.then(
      (ms) => {
        stream = ms;
        if (over) return stop();
        if (video.current) {
          video.current.srcObject = ms;
          video.current.play().catch(() => {});
        }
      },
      () => fail("blocked"),
    );

    Promise.all([loadFaceDetector(), opened]).then(
      ([detector]) => {
        let check: LiveCheck = newCheck();
        let photo = "";
        let wanted = { text: "", since: 0 };
        const look = () => {
          if (over) return;
          timer = window.setTimeout(look, EVERY_MS);
          const v = video.current;
          if (!v || v.readyState < 2 || !v.videoWidth) return;
          const now = performance.now();
          const seen = readFrame(detector.detectForVideo(v, now).detections, v.videoWidth, v.videoHeight);
          const before = check.step;
          check = advance(check, seen, now);
          if (before === "straight" && check.step === "turn") photo = snapshot(v);
          if (check.step === "passed") {
            stop();
            markFaceChecked();
            setTip("");
            setShot(photo);
            setPhase("done");
            return;
          }
          setPhase(check.step);
          const text = seen.see === "face" ? "" : seen.see === "nobody" && brightness(v) < 35 ? TOO_DARK : FIX[seen.see];
          if (text !== wanted.text) wanted = { text, since: now };
          if (!text || now - wanted.since > TIP_AFTER_MS) setTip(text);
        };
        look();
      },
      () => fail("failed"),
    );
    return stop;
  }, [attempt, shot, markFaceChecked]);

  // Next keeps visited pages alive in the background, so never leave someone's picture on this one.
  useEffect(
    () => () => {
      setShot("");
      setTip("");
      setPhase("starting");
    },
    [],
  );

  const retry = () => {
    setPhase("starting");
    setAttempt((a) => a + 1);
  };
  const stuck = phase === "blocked" || phase === "failed";

  return (
    <div className="on-hero flex min-h-dvh flex-col bg-hero pt-[env(safe-area-inset-top)] text-on-hero">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-6">
        <div className="flex h-14 flex-none items-center justify-between">
          <h1 className="text-[1.05rem] font-bold">Selfie check</h1>
          {phase !== "done" && (
            <button type="button" aria-label="Close" onClick={onClose} className="-mr-2 grid size-11 place-items-center rounded-full hover:bg-hero-2">
              <X size={26} />
            </button>
          )}
        </div>

        <div className="grid flex-1 content-center justify-items-center gap-6 py-6">
          <div className="relative">
            <div className={`relative aspect-[4/5] w-[min(72vw,300px)] overflow-hidden rounded-[50%] bg-hero-2 ring-4 transition-shadow ${phase === "done" ? "ring-accept" : tip || stuck ? "ring-on-hero-muted" : "ring-danfo"}`}>
              {shot ? (
                // A picture straight from the camera, so next/image has nothing to optimise.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={shot} alt="Your selfie" className="size-full object-cover" />
              ) : (
                <video ref={video} playsInline muted className="size-full -scale-x-100 object-cover" aria-label="Camera preview" />
              )}
              {phase === "starting" && (
                <span className="absolute inset-0 grid place-items-center">
                  <LoaderCircle size={32} className="animate-spin text-on-hero-muted" aria-hidden />
                </span>
              )}
              {phase === "done" && (
                <span className="absolute inset-0 grid place-items-center bg-black/35">
                  <CircleCheck size={64} className="text-danfo" aria-hidden />
                </span>
              )}
            </div>
            {phase === "turn" && !tip && (
              <>
                <ArrowLeft size={30} strokeWidth={2.6} className="absolute top-1/2 -left-2 -translate-x-full -translate-y-1/2 animate-pulse text-danfo" aria-hidden />
                <ArrowRight size={30} strokeWidth={2.6} className="absolute top-1/2 -right-2 translate-x-full -translate-y-1/2 animate-pulse text-danfo" aria-hidden />
              </>
            )}
          </div>
          <p className="grid min-h-[3.4rem] max-w-[19rem] place-items-center text-center text-[1.1rem] leading-snug font-semibold" aria-live="polite">
            {tip || HINT[phase]}
          </p>
        </div>
      </div>

      <div className="pb-[calc(20px+env(safe-area-inset-bottom))]">
        <div className="mx-auto grid w-full max-w-md gap-3 px-6 pt-2">
          {stuck && (
            <>
              <button type="button" onClick={retry} className="min-h-14 rounded-full bg-danfo text-[1.05rem] font-bold text-on-danfo hover:brightness-95">
                Try again
              </button>
              <button type="button" onClick={onClose} className="min-h-14 rounded-full bg-hero-2 text-[1.05rem] font-bold">
                Go back
              </button>
            </>
          )}
          {phase === "done" ? (
            <button type="button" onClick={onDone} className="min-h-14 rounded-full bg-danfo text-[1.05rem] font-bold text-on-danfo hover:brightness-95">
              Continue
            </button>
          ) : (
            <p className="text-center text-[0.86rem] text-on-hero-muted">This happens on your phone. Your selfie isn&apos;t saved or sent.</p>
          )}
        </div>
      </div>
    </div>
  );
}

/** The part of the picture inside the oval, mirrored like the preview. */
function snapshot(v: HTMLVideoElement) {
  const c = document.createElement("canvas");
  c.width = 480;
  c.height = 600;
  const ctx = c.getContext("2d");
  if (!ctx) return "";
  const { x, y, w, h } = ovalCrop(v.videoWidth, v.videoHeight);
  ctx.translate(c.width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(v, x, y, w, h, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85);
}
