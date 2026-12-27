"use client";

import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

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
export function AuthStep({ title, back, children, footer }: { title: string; back?: string; children: ReactNode; footer: ReactNode }) {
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
        <h1 className="mt-4 text-[1.85rem] leading-tight font-bold tracking-tight">{title}</h1>
        <div className="mt-5 grid gap-5">{children}</div>
      </div>
      <div className="sticky bottom-0 bg-surface pb-[calc(16px+env(safe-area-inset-bottom))]">
        <div className="mx-auto w-full max-w-md px-6 pt-3">{footer}</div>
      </div>
    </div>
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

/** The welcome illustration: a car, a customer's offer and the driver's yes. */
export function DealIllustration() {
  return (
    <svg viewBox="0 0 300 190" className="h-auto w-full max-w-[300px]" aria-hidden>
      {[
        [30, 30, "#d5f02a", 0],
        [262, 22, "#ffffff", 20],
        [250, 120, "#d5f02a", -30],
        [40, 132, "#ffffff", 45],
        [150, 12, "#8e939b", 10],
        [280, 70, "#8e939b", 60],
      ].map(([x, y, c, r], i) => (
        <rect key={i} x={x as number} y={y as number} width="10" height="4" rx="2" fill={c as string} transform={`rotate(${r} ${x} ${y})`} />
      ))}
      <ellipse cx="150" cy="172" rx="108" ry="8" fill="#ffffff" opacity="0.08" />
      <path d="M52 150v-18c0-9 6-15 15-16l46-5 22-24c4-4 9-6 15-6h56c7 0 13 2 17 7l22 23 33 5c10 2 16 9 16 19v15c0 3-3 6-6 6H58c-3 0-6-3-6-6z" fill="#d5f02a" />
      <path d="M121 110l18-20c3-2 6-4 9-4h23v24zM179 86h24c5 0 9 2 12 6l17 18h-53z" fill="#1f201c" />
      <path d="M170 113v34" stroke="#9fb31a" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="96" cy="156" r="18" fill="#3a3c40" />
      <circle cx="96" cy="156" r="7" fill="#e9e9e2" />
      <circle cx="232" cy="156" r="18" fill="#3a3c40" />
      <circle cx="232" cy="156" r="7" fill="#e9e9e2" />
      <g>
        <rect x="18" y="44" width="108" height="40" rx="14" fill="#ffffff" />
        <path d="M44 84l-6 12 18-12z" fill="#ffffff" />
        <text x="72" y="70" textAnchor="middle" fontFamily="var(--font-martian), monospace" fontWeight="700" fontSize="15" fill="#0f100d">
          ₦2,500?
        </text>
      </g>
      <g>
        <rect x="178" y="30" width="104" height="40" rx="14" fill="#d5f02a" />
        <path d="M246 70l8 12-18-12z" fill="#d5f02a" />
        <text x="230" y="56" textAnchor="middle" fontFamily="var(--font-figtree), sans-serif" fontWeight="800" fontSize="15" fill="#12140a">
          Deal ✓
        </text>
      </g>
    </svg>
  );
}
