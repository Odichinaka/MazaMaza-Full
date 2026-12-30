// The selfie check: is there one real, live face in front of the camera? It runs entirely in the browser with Google's
// MediaPipe face detector, so nobody's photo leaves their phone. It shows a person is there, not who they are:
// matching a face to a NIN needs an ID-check provider.
//
// The files are served from public/face: the model is kept there (BlazeFace short range, Apache 2.0), and the program
// is copied from node_modules by scripts/copy-public-files.mjs. About 4 MB in all, fetched when the camera opens.

import type { Detection, FaceDetector } from "@mediapipe/tasks-vision";

// MediaPipe sends Google usage and speed statistics (never pictures) and has no setting to stop it, so its log address
// is refused here. After updating the package, check it still logs to this address and nowhere else.
const METRICS = "https://odml.pa.googleapis.com/";
let metricsBlocked = false;
function blockMetrics() {
  if (metricsBlocked) return;
  metricsBlocked = true;
  const real = window.fetch;
  window.fetch = (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    return url.startsWith(METRICS) ? Promise.reject(new TypeError("Not sent")) : real.call(window, input, init);
  };
}

let detector: Promise<FaceDetector> | null = null;
export const loadFaceDetector = () =>
  (detector ??= (async () => {
    blockMetrics();
    const { FaceDetector } = await import("@mediapipe/tasks-vision");
    return FaceDetector.createFromOptions(
      { wasmLoaderPath: "/face/vision_wasm_internal.js", wasmBinaryPath: "/face/vision_wasm_internal.wasm" },
      { baseOptions: { modelAssetPath: "/face/blaze_face_short_range.tflite", delegate: "CPU" }, runningMode: "VIDEO", minDetectionConfidence: 0.6 },
    );
  })().catch((e) => {
    detector = null; // try again next time
    throw e;
  }));

/** The part of the camera picture that shows in the oval: the middle, 4 wide by 5 tall. */
export function ovalCrop(width: number, height: number) {
  const w = Math.min(width, height * 0.8);
  const h = w / 0.8;
  return { x: (width - w) / 2, y: (height - h) / 2, w, h };
}

/** What one camera frame shows. `turn` is 0 looking straight ahead, and about ±1 with the head turned 30° to a side. */
export type Reading = { see: "nobody" | "many" | "far" | "close" | "aside" } | { see: "face"; turn: number };

export function readFrame(found: Pick<Detection, "boundingBox" | "keypoints">[], width: number, height: number): Reading {
  const faces = found.filter((d) => d.boundingBox && d.keypoints.length >= 3).sort((a, b) => b.boundingBox!.width - a.boundingBox!.width);
  if (!faces.length) return { see: "nobody" };
  const box = faces[0].boundingBox!;
  if (faces[1] && faces[1].boundingBox!.width > box.width / 2) return { see: "many" };
  const crop = ovalCrop(width, height);
  if (box.width < crop.w * 0.3) return { see: "far" };
  if (box.width > crop.w * 0.95) return { see: "close" };
  const offX = Math.abs(box.originX + box.width / 2 - (crop.x + crop.w / 2)) / crop.w;
  const offY = Math.abs(box.originY + box.height / 2 - (crop.y + crop.h / 2)) / crop.h;
  if (offX > 0.24 || offY > 0.24) return { see: "aside" };
  // The nose sticks out in front of the eyes, so turning the head slides it along the line between them. Moving,
  // tilting or turning a flat picture of a face doesn't, which is what tells the two apart.
  const [eyeA, eyeB, nose] = faces[0].keypoints.map((k) => [k.x * width, k.y * height]);
  const [dx, dy] = [eyeB[0] - eyeA[0], eyeB[1] - eyeA[1]];
  const along = ((nose[0] - eyeA[0]) * dx + (nose[1] - eyeA[1]) * dy) / (dx * dx + dy * dy || 1);
  return { see: "face", turn: (along - 0.5) * 2 };
}

const STRAIGHT = 0.25;
// A head turned about 22°. A flat picture never read above 0.5 in tests, however it was tilted.
const TURNED = 0.6;
/** How long, in milliseconds, each pose has to hold, and how long the face may drop out before starting again. */
const HOLD_STRAIGHT = 700;
const HOLD_TURNED = 200;
const LOST = 500;

export interface LiveCheck {
  step: "straight" | "turn" | "passed";
  /** When the pose this step wants began, and when a face was last seen. */
  since: number | null;
  seen: number;
}
export const newCheck = (): LiveCheck => ({ step: "straight", since: null, seen: 0 });

/** Moves the check on by one frame: look straight ahead, then turn, without the face ever leaving the picture. */
export function advance(c: LiveCheck, r: Reading, at: number): LiveCheck {
  if (c.step === "passed") return c;
  const gone = r.see === "nobody" || r.see === "many";
  const seen = gone ? c.seen : at;
  if (c.step === "turn" && (r.see === "many" || at - seen > LOST)) return newCheck();
  const turn = r.see === "face" ? Math.abs(r.turn) : null;
  const posed = turn !== null && (c.step === "straight" ? turn < STRAIGHT : turn > TURNED);
  if (!posed) return { ...c, since: null, seen };
  const since = c.since ?? at;
  if (c.step === "straight") return at - since >= HOLD_STRAIGHT ? { step: "turn", since: null, seen } : { ...c, since, seen };
  return at - since >= HOLD_TURNED ? { step: "passed", since: null, seen } : { ...c, since, seen };
}

/** How bright the camera picture is, from 0 (black) to 255. */
export function brightness(video: HTMLVideoElement) {
  const c = document.createElement("canvas");
  c.width = c.height = 16;
  const ctx = c.getContext("2d");
  if (!ctx) return 255;
  ctx.drawImage(video, 0, 0, 16, 16);
  const { data } = ctx.getImageData(0, 0, 16, 16);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
  return sum / 256;
}
