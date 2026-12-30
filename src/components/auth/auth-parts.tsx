"use client";

import { ArrowLeft, ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import type { Role } from "@/lib/types";

export const PHONE_KEY = "maza-login-phone";
/** Development only: the sign-in code the server would have texted, when no SMS key is set. */
export const DEV_CODE_KEY = "maza-dev-code";

export const readSession = (key: string) => {
  try {
    return sessionStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
};
export const writeSession = (key: string, value: string) => {
  try {
    sessionStorage.setItem(key, value);
  } catch {}
};
export const removeSession = (key: string) => {
  try {
    sessionStorage.removeItem(key);
  } catch {}
};

/** Plain white step screen: back arrow, big title, content, and a button pinned to the bottom. */
export function AuthStep({ title, badge, back, children, footer }: { title: string; badge?: ReactNode; back?: string; children: ReactNode; footer: ReactNode }) {
  const router = useRouter();
  return (
    <div className="flex min-h-dvh flex-col bg-surface pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-6">
        <div className="flex h-14 items-center">
          {back && (
            <button type="button" aria-label="Back" onClick={() => router.push(back)} className="-ml-2 grid size-11 place-items-center rounded-full hover:bg-surface-2">
              <ArrowLeft size={26} />
            </button>
          )}
        </div>
        {badge}
        <h1 className="mt-4 text-[1.85rem] leading-tight font-bold tracking-tight">{title}</h1>
        <div className="mt-5 grid gap-5">{children}</div>
      </div>
      <div className="sticky bottom-0 bg-surface pb-[calc(16px+env(safe-area-inset-bottom))]">
        <div className="mx-auto w-full max-w-md px-6 pt-3">{footer}</div>
      </div>
    </div>
  );
}

/** A tappable row: an icon, a label, and what it means. */
export function ChoiceRow({ icon, label, sub, onClick, disabled }: { icon: ReactNode; label: string; sub: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex min-h-16 items-center gap-4 rounded-2xl border-[1.5px] border-line bg-surface px-4 py-3 text-left transition-colors enabled:hover:border-ink disabled:opacity-60"
    >
      <span className="grid size-11 flex-none place-items-center rounded-full bg-surface-2 text-brand">{icon}</span>
      <span className="min-w-0 flex-1">
        <b className="block text-[1.05rem] font-semibold">{label}</b>
        <small className="block text-[0.84rem] text-muted">{sub}</small>
      </span>
      <ChevronRight size={20} className="flex-none text-muted" aria-hidden />
    </button>
  );
}

/** The big button at the bottom of sign-up and welcome screens: chartreuse, or soft grey for the second choice. */
export function PillButton({
  children,
  disabled,
  onClick,
  type = "button",
  tone = "accent",
}: {
  children: ReactNode;
  disabled?: boolean;
  onClick?: () => void;
  type?: "button" | "submit";
  tone?: "accent" | "soft";
}) {
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`min-h-14 w-full rounded-full text-[1.05rem] font-bold transition disabled:opacity-40 ${
        tone === "accent" ? "bg-danfo text-on-danfo enabled:hover:brightness-95" : "bg-surface-2 text-ink enabled:hover:bg-line"
      }`}
    >
      {children}
    </button>
  );
}

export function NigeriaFlag({ size = 22 }: { size?: number }) {
  return (
    <svg width={size * 1.4} height={size} viewBox="0 0 28 20" aria-hidden className="flex-none overflow-hidden rounded-[3px]">
      <rect width="28" height="20" fill="#ffffff" />
      <rect width="9.33" height="20" fill="#008751" />
      <rect x="18.67" width="9.33" height="20" fill="#008751" />
    </svg>
  );
}

const BUBBLES: Record<Role, [offer: string, answer: string]> = {
  passenger: ["₦2,500?", "Deal ✓"],
  driver: ["₦2,500", "All yours ✓"],
  rider: ["Parcel?", "On my way ✓"],
};

/** The picture on the log in and sign-up screens: a car or a dispatch bike, and the two sides talking. */
export function DealIllustration({ role = "passenger" }: { role?: Role }) {
  const [offer, answer] = BUBBLES[role];
  return (
    <svg viewBox="0 0 300 190" className="h-auto w-full max-w-[300px]" aria-hidden>
      {[
        [30, 30, "#d5f02a", 0],
        [262, 22, "#ffffff", 20],
        [262, 112, "#d5f02a", -30],
        [34, 132, "#ffffff", 45],
        [150, 12, "#8e939b", 10],
        [280, 70, "#8e939b", 60],
      ].map(([x, y, c, r], i) => (
        <rect key={i} x={x as number} y={y as number} width="10" height="4" rx="2" fill={c as string} transform={`rotate(${r} ${x} ${y})`} />
      ))}
      <ellipse cx="150" cy="174" rx="108" ry="8" fill="#ffffff" opacity="0.08" />
      {role === "rider" ? <Motorbike /> : <DealCar />}
      <g>
        <rect x="18" y={role === "rider" ? 26 : 44} width="108" height="40" rx="14" fill="#ffffff" />
        <path d={role === "rider" ? "M84 66l12 12 6-12z" : "M44 84l-6 12 18-12z"} fill="#ffffff" />
        <text x="72" y={role === "rider" ? 52 : 70} textAnchor="middle" fontFamily="var(--font-martian), monospace" fontWeight="700" fontSize="15" fill="#0f100d">
          {offer}
        </text>
      </g>
      <g>
        <rect x="170" y="30" width="116" height="40" rx="14" fill="#d5f02a" />
        <path d="M246 70l8 12-18-12z" fill="#d5f02a" />
        <text x="228" y="56" textAnchor="middle" fontFamily="var(--font-figtree), sans-serif" fontWeight="800" fontSize="15" fill="#12140a">
          {answer}
        </text>
      </g>
    </svg>
  );
}

function DealCar() {
  return (
    <>
      <path d="M52 150v-18c0-9 6-15 15-16l46-5 22-24c4-4 9-6 15-6h56c7 0 13 2 17 7l22 23 33 5c10 2 16 9 16 19v15c0 3-3 6-6 6H58c-3 0-6-3-6-6z" fill="#d5f02a" />
      <path d="M121 110l18-20c3-2 6-4 9-4h23v24zM179 86h24c5 0 9 2 12 6l17 18h-53z" fill="#1f201c" />
      <path d="M170 113v34" stroke="#9fb31a" strokeWidth="2.5" strokeLinecap="round" />
      <Wheel x={96} />
      <Wheel x={232} />
    </>
  );
}

/** A dispatch bike with its delivery box. */
function Motorbike() {
  return (
    <>
      <path d="M206 94l22 58" stroke="#8e939b" strokeWidth="7" strokeLinecap="round" />
      <path d="M92 152l52-10" stroke="#8e939b" strokeWidth="7" strokeLinecap="round" />
      <path d="M116 158h44" stroke="#e9e9e2" strokeWidth="6" strokeLinecap="round" />
      <path d="M78 122h66c8 0 13-3 17-9l9-13c2-3 5-5 9-5h24c4 0 7 2 8 6l3 9c1 3-1 6-4 7l-14 4c-7 2-11 6-13 13l-3 11c-1 4-4 6-8 6h-42c-4 0-7-2-9-6-5-10-14-14-26-14H78c-5 0-5-9 0-9z" fill="#d5f02a" />
      <path d="M106 112h42c5 0 8 3 8 6s-3 5-7 5h-43c-4 0-6-2-6-5s2-6 6-6z" fill="#3a3c40" />
      <path d="M196 88h14l8-8" fill="none" stroke="#e9e9e2" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="217" cy="103" r="7" fill="#ffffff" />
      <rect x="52" y="78" width="52" height="42" rx="7" fill="#ffffff" />
      <path d="M52 92h52M78 78v14" stroke="#c9cbc2" strokeWidth="3" />
      <Wheel x={90} />
      <Wheel x={228} />
    </>
  );
}

function Wheel({ x }: { x: number }) {
  return (
    <>
      <circle cx={x} cy="156" r="18" fill="#3a3c40" />
      <circle cx={x} cy="156" r="7" fill="#e9e9e2" />
    </>
  );
}
