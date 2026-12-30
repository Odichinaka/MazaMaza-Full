import Link from "next/link";
import { naira } from "@/lib/format";
import { DayTicket } from "./day-ticket";

/** Prices are the ones in Admin → Settings (app/page.tsx reads them). */
export function DriveSection({ ticketCar, ticketBike }: { ticketCar: number; ticketBike: number }) {
  return (
    <section className="section drive" id="drive">
      <div className="wrap drive-grid">
        <div className="drive-copy">
          <p className="kicker">For drivers &amp; riders</p>
          <h2>Pay for the day. Keep every naira.</h2>
          <p>No commission. Only buy a ticket on days you work.</p>
          <div className="prices">
            <span>
              <b>{naira(ticketCar)}</b> a day · car
            </span>
            <span>
              <b>{naira(ticketBike)}</b> a day · bike
            </span>
          </div>
          <div className="band-ctas">
            <Link className="btn btn-primary btn-lg" href="/signup/driver">
              Drive a car
            </Link>
            <Link className="btn btn-primary btn-lg" href="/signup/rider">
              Deliver by bike
            </Link>
          </div>
        </div>
        <div className="ticket-wrap">
          <DayTicket price={ticketCar} />
        </div>
      </div>
    </section>
  );
}
