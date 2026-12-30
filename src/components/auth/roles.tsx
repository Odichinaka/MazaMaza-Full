"use client";

import { Bike, Car, UserRound, type LucideIcon } from "lucide-react";
import type { Role } from "@/lib/types";
import { ChoiceRow } from "./auth-parts";
import { usePickedRole } from "./onboarding";

export const ROLES: Record<Role, { icon: LucideIcon; label: string; text: string }> = {
  passenger: { icon: UserRound, label: "Passenger", text: "Book rides and send parcels at your price." },
  driver: { icon: Car, label: "Driver", text: "Carry passengers in your car." },
  rider: { icon: Bike, label: "Rider", text: "Deliver parcels on your motorbike." },
};

/** Passenger, driver or rider: three rows that say what each one does. */
export function RoleRows({ onPick }: { onPick: (role: Role) => void }) {
  return (Object.keys(ROLES) as Role[]).map((role) => {
    const { icon: Icon, label, text } = ROLES[role];
    return <ChoiceRow key={role} icon={<Icon size={22} aria-hidden />} label={label} sub={text} onClick={() => onPick(role)} />;
  });
}

/** Says which sign-up this is, on the steps all three share. */
export function RoleBadge() {
  const role = usePickedRole();
  if (!role) return null;
  const { icon: Icon, label } = ROLES[role];
  return (
    <p className="mt-2 -mb-1 inline-flex items-center gap-1.5 self-start rounded-full bg-danfo px-3 py-1 text-[0.82rem] font-bold text-on-danfo">
      <Icon size={16} aria-hidden /> {label} sign-up
    </p>
  );
}
