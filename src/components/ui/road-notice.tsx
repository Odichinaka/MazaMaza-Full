import { TriangleAlert } from "lucide-react";
import type { Route } from "@/lib/routing";

const about = (km: number) => `about ${km} km`;

/** Says so when no road we know of goes all the way, for parts of the state reached by boat or on foot. */
export function RoadNotice({ route, from, to, driver }: { route: Route | null; from: string; to: string; driver?: boolean }) {
  const says: string[] = [];
  if (route?.noRoad) says.push(`We don't know of any road between ${from} and ${to}. The distance, time and fare here are only a guess, and the trip may need a boat. ${driver ? "Agree the route with your customer first." : "Agree the route with your driver first."}`);
  if (route?.gap?.from) says.push(`The nearest road we know is ${about(route.gap.from)} from ${from}, so ${driver ? "you" : "a driver"} may not be able to reach that exact spot.`);
  if (route?.gap?.to) says.push(`The road we know stops ${about(route.gap.to)} before ${to}. The last part may be by boat or on foot.`);
  if (!says.length) return null;
  return (
    <div role="note" className="flex items-start gap-2.5 rounded-xl bg-danfo-soft px-3 py-2.5 text-[0.84rem]">
      <TriangleAlert size={18} className="mt-0.5 flex-none" aria-hidden />
      <div className="grid gap-1">
        {says.map((t) => (
          <p key={t}>{t}</p>
        ))}
      </div>
    </div>
  );
}
