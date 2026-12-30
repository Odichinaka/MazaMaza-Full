import Image from "next/image";
import Link from "next/link";
import booking from "./booking.webp";

export function WebAppBand() {
  return (
    <section className="band" id="start">
      <div className="stripes" aria-hidden="true" />
      <div className="wrap band-grid">
        <div className="band-copy">
          <h2>No app to download.</h2>
          <p>Open Maza-Maza in your browser and go.</p>
          <div className="band-ctas">
            <Link className="btn btn-danfo btn-lg" href="/ride">
              Book a ride
            </Link>
            <Link className="btn btn-line btn-lg" href="/signup/driver">
              Start driving
            </Link>
          </div>
        </div>
        <div className="phone">
          {/* A picture of the real booking screen (booking.webp, beside this file). Take a new one when that screen changes. */}
          <Image className="phone-screen" src={booking} alt="The Maza-Maza booking screen in a phone browser" unoptimized />
        </div>
      </div>
    </section>
  );
}
