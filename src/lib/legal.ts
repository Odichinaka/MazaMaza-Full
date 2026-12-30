// Terms of Service and Privacy Policy. DRAFTS for legal review: not in force until counsel signs them off.
// Square-bracket text is a placeholder to fill in. Notes are questions for counsel and come out of the final version.

export type Block = string | { list: string[] } | { note: string };

export interface LegalSection {
  id: string;
  title: string;
  blocks: Block[];
}

export interface LegalDoc {
  slug: "terms" | "privacy";
  title: string;
  intro: string;
  sections: LegalSection[];
}

export const LEGAL_VERSION = "Draft 0.1, 24 November 2026";

export const TERMS: LegalDoc = {
  slug: "terms",
  title: "Terms of Service",
  intro:
    "These terms are the agreement between you and Maza-Maza when you use our website, web app or tracking links to book rides, send packages, or drive and deliver. Please read them. They are written to be plain, but they are still a legal agreement.",
  sections: [
    {
      id: "who-we-are",
      title: "Who we are",
      blocks: [
        "Maza-Maza is operated by [Company legal name], a company registered in Nigeria (RC [number]), with its registered office at [address], Port Harcourt, Rivers State (“Maza-Maza”, “we”, “us”).",
        "These terms apply to customers (people who book rides or send packages), drivers (cars), riders (motorbike dispatch), and receivers who open a delivery tracking link. By creating an account or using the service, you agree to these terms and to our Privacy Policy. If you don’t agree, please don’t use Maza-Maza.",
      ],
    },
    {
      id: "what-we-do",
      title: "What Maza-Maza is",
      blocks: [
        "Maza-Maza is a technology platform. It lets customers and independent drivers and riders find each other, agree a fare and keep in touch during a trip or delivery.",
        "Drivers and riders are independent. They are not our employees or agents, and they provide the ride or delivery to you directly. We don’t own or operate the vehicles.",
        { note: "Confirm this positioning against Rivers State transport rules, any e-hailing or dispatch permit requirements, and any restrictions on commercial motorcycles in parts of Port Harcourt." },
      ],
    },
    {
      id: "eligibility",
      title: "Who can use it",
      blocks: [
        {
          list: [
            "You must be 18 or older.",
            "Maza-Maza works in Port Harcourt for now. Trips must start in our service area.",
            "You need a Nigerian mobile number, and you must give true and up-to-date details.",
            "One account per person. Your account is personal: don’t share it or let anyone else use it.",
          ],
        },
      ],
    },
    {
      id: "account",
      title: "Your account",
      blocks: [
        "You sign up and log in with your phone number and a one-time code we send by SMS, or with your Google account. You then add your name and email, and your phone number if you used Google. You may also set a password later and use it to log in with your email.",
        "Keep your phone and any password safe. You are responsible for what happens on your account. Tell us at once at [support email] if you think someone else has used it.",
        "For safety, we may ask you to confirm who you are, for example with a selfie face check.",
      ],
    },
    {
      id: "fares",
      title: "How fares work",
      blocks: [
        {
          list: [
            "The customer offers a price for the trip. We may show a suggested fare, worked out from distance, time, fuel cost, traffic and vehicle type. It is only a guide.",
            "Drivers and riders can accept the offer or reply with their own price.",
            "The trip is booked when the customer accepts a driver’s or rider’s offer. That agreed price is fixed for the trip as booked. Nobody can ask for more on the road.",
            "If you change the trip on the way, for example to a new drop-off, agree any new price in the app first.",
            "Next-job offers: when a driver or rider is about to finish a trip, a nearby customer may book them as their next job and pay 10% less than the price they agree. The app shows this before you confirm.",
          ],
        },
        "If a driver or rider asks for more than the agreed price, don’t pay it, and report it in the app.",
      ],
    },
    {
      id: "paying",
      title: "Paying for trips",
      blocks: [
        "Customers pay the driver or rider directly, in cash or by bank transfer, at the end of the trip. Maza-Maza does not collect, hold or refund fares, and takes no commission from them.",
        "The app keeps a record of each trip and the agreed price. If there is a dispute about payment, report it in the app. We will look into it and may take action against an account, but we are not responsible for paying or refunding the fare.",
      ],
    },
    {
      id: "day-tickets",
      title: "Drivers and riders: day tickets and wallet",
      blocks: [
        {
          list: [
            "We don’t take commission. To receive trip requests, drivers and riders buy a day ticket at the price shown in the app. A ticket is valid for [the calendar day it is bought / 24 hours from purchase].",
            "Tickets are paid from your Maza-Maza wallet. You top up the wallet through our payment partner, Paystack. The wallet is not a bank account and earns no interest. It can only be used to buy tickets [and can / cannot be withdrawn].",
            "Tickets can’t be refunded once active, unless we cancel them because of a fault on our side or the law requires a refund.",
            "We may change ticket prices. We’ll show the new price in the app before you buy.",
            "You are responsible for your own taxes on what you earn.",
          ],
        },
        { note: "Confirm whether the wallet raises any CBN stored-value or payments licensing points, VAT treatment of day tickets, and the withdrawal/refund policy." },
      ],
    },
    {
      id: "driver-rules",
      title: "Drivers and riders: requirements",
      blocks: [
        "Before you can go online, you must pass our checks and keep passing them:",
        {
          list: [
            "Identity (NIN) and a selfie that matches it.",
            "A valid driver’s licence, and vehicle papers including registration, roadworthiness and the insurance the law requires.",
            "A guarantor we can contact.",
            "Your vehicle must be safe, clean and the one we approved. Keep your documents current and tell us when anything changes.",
          ],
        },
        "On every trip: obey traffic laws, never drive or ride under the influence of alcohol or drugs, never let anyone else use your account or vehicle for Maza-Maza trips, charge only the agreed price, and never carry passengers on a dispatch bike.",
        { note: "Confirm the licence/permit requirement for dispatch riders, the minimum insurance drivers must hold (compulsory third-party and any passenger cover), and the independent-contractor classification." },
      ],
    },
    {
      id: "scheduled",
      title: "Scheduled and airport rides",
      blocks: [
        "You can book a ride for later. For airport rides, the pickup time we suggest is an estimate based on your flight time and expected traffic. You remain responsible for reaching your flight on time.",
        "We send reminders before a scheduled ride. If your driver cancels, we will tell you as soon as we know so you can rebook. We are not responsible for missed flights or appointments.",
      ],
    },
    {
      id: "cancellations",
      title: "Cancellations and no-shows",
      blocks: [
        "Either side can cancel before the trip starts, and the app asks for a reason. Drivers and riders should wait at least [5] minutes at the pickup.",
        "Repeated late cancellations or no-shows may lead to limits on your account. [There are no cancellation fees at launch.]",
      ],
    },
    {
      id: "packages",
      title: "Sending packages",
      blocks: [
        "If you send a package, you must describe it honestly, pack it safely and have the right to send it. You confirm that the receiver is happy to get the tracking link and messages about the delivery.",
        "You must not send:",
        {
          list: [
            "anything illegal, stolen, or that needs a licence you don’t have, including drugs and weapons",
            "explosive, flammable, toxic or other dangerous goods",
            "cash, jewellery or items worth more than [₦ amount]",
            "live animals, human remains, or anything that could harm the rider or others",
          ],
        },
        "A rider may refuse a package they believe breaks these rules. We may share information with the police if we believe a package is illegal.",
        "Riders must take reasonable care of packages. To the extent the law allows, any liability we have for loss or damage is limited to [₦ amount] per package.",
      ],
    },
    {
      id: "safety",
      title: "Safety",
      blocks: [
        "Maza-Maza is not an emergency service. In an emergency, call 112.",
        "During a trip, the SOS button lets you call 112, alert our safety team with your location and trip details, and send a live-location link to people you trust. You can also share your trip or your live location with a link.",
        "Anyone with a live-location or trip link can see your location until the link ends or you stop sharing. Only send it to people you trust.",
        "We may contact the police or emergency services if we believe someone is in danger, or where the law requires.",
      ],
    },
    {
      id: "conduct",
      title: "Rules for everyone",
      blocks: [
        "Treat everyone with respect. You must not:",
        {
          list: [
            "harass, threaten, assault or abuse anyone, or make sexual comments or contact",
            "discriminate against anyone because of their tribe, religion, gender, disability or any other personal characteristic",
            "carry weapons, or use Maza-Maza for anything illegal",
            "commit fraud, for example fake trips, false locations, extra accounts or abusing discounts",
            "damage vehicles, or leave a mess beyond normal use",
          ],
        },
        "If you break these rules, we may warn you, suspend you or close your account, and we may report serious matters to the police.",
      ],
    },
    {
      id: "ratings",
      title: "Ratings and reviews",
      blocks: [
        "Customers can rate their driver or rider after a trip and leave a short review. A driver’s rating is the average of the stars customers gave. Keep reviews honest and respectful. We may remove reviews that are abusive, fake or share someone’s personal details.",
        "Low ratings may lead us to review an account. You allow us to show your rating in the app.",
      ],
    },
    {
      id: "liability",
      title: "Our responsibility to you",
      blocks: [
        "We work hard to keep Maza-Maza running and the people on it checked. But we can’t promise that a driver will always be available, or that times and suggested prices will be exact.",
        "Drivers and riders are responsible for the rides and deliveries they provide. To the extent the law allows, we are not liable for indirect or unforeseeable losses, for losses caused by other users, or for events outside our reasonable control.",
        "Where we are liable, our total liability to you is limited to [the greater of ₦[amount] or the amount you paid us in the 12 months before the claim].",
        "Nothing in these terms limits any liability that the law does not allow us to limit, or your rights under the Federal Competition and Consumer Protection Act 2018.",
        "You agree to cover our reasonable losses if you break these terms or the law while using Maza-Maza.",
        { note: "Review the liability cap amounts, the indemnity scope and consumer-protection compliance." },
      ],
    },
    {
      id: "closing",
      title: "Suspending or closing accounts",
      blocks: [
        "You can close your account at any time by contacting support at [support email].",
        "We may suspend or close an account if someone breaks these terms, puts others at risk, commits fraud, or if the law requires it. Where we can, we will tell you why. You can ask us to review the decision by contacting support.",
        "What happens to your data when an account closes is explained in our Privacy Policy.",
      ],
    },
    {
      id: "changes",
      title: "Changes to these terms",
      blocks: ["We may update these terms. We will tell you in the app at least [14] days before an important change takes effect. If you keep using Maza-Maza after that, the new terms apply."],
    },
    {
      id: "law",
      title: "Law and disputes",
      blocks: [
        "These terms are governed by the laws of the Federal Republic of Nigeria.",
        "If you have a complaint, contact us first at [support email] so we can try to fix it. If we can’t resolve it within 30 days, either side may refer it to mediation. If mediation fails, the dispute will be decided by arbitration under the Arbitration and Mediation Act 2023, seated in Port Harcourt and conducted in English.",
        { note: "Confirm the dispute clause is enforceable against consumers, and whether courts in Port Harcourt should be the forum instead." },
      ],
    },
    {
      id: "contact",
      title: "Contact us",
      blocks: ["[Company legal name], [address], Port Harcourt, Rivers State. Email: [support email]. Phone: [support phone]."],
    },
  ],
};

export const PRIVACY: LegalDoc = {
  slug: "privacy",
  title: "Privacy Policy",
  intro:
    "This policy explains what personal data Maza-Maza collects when you use our website, web app and tracking links, why we use it, who we share it with, and your rights under the Nigeria Data Protection Act 2023 (NDPA).",
  sections: [
    {
      id: "controller",
      title: "Who is responsible for your data",
      blocks: ["[Company legal name] (RC [number]), [address], Port Harcourt, Rivers State, is the data controller. Contact our Data Protection Officer at [dpo email]."],
    },
    {
      id: "what-we-collect",
      title: "Data we collect",
      blocks: [
        {
          list: [
            "Account: phone number, name and email. If you use Google, we get your name, email address and profile picture from Google. If you set a password, we keep only a protected hash of it, never the password itself.",
            "Verification for drivers and riders: NIN and ID details, driver’s licence, photos of documents, a selfie and liveness check, vehicle details, plate number and vehicle papers, and your guarantor’s name, phone number and relationship to you.",
            "Face check for customers (optional): a selfie to confirm it’s really you. Face data is sensitive personal data, so we only use it with your explicit consent.",
            "Location: your precise location when you set a pickup, during trips, while drivers and riders are online, and while you share a live-location link or send an SOS. We don’t track you when the app is closed.",
            "Trips and deliveries: pickup and drop-off, route, times, offers and the agreed price, payment method (cash or transfer), vehicle class, flight number and time for airport rides, package description, and the receiver’s name and phone number.",
            "Messages: in-app chat between customers and drivers or riders; messages to support; reports and SOS alerts.",
            "Ratings and reviews customers give, and drivers and riders receive.",
            "Payments: wallet top-ups and day-ticket purchases by drivers and riders. Paystack processes card and bank details. We receive the amount, reference and payment status, not your full card number.",
            "Emergency contacts: names and phone numbers you add. Please only add people who are happy to be contacted.",
            "Device and usage: device and browser type, IP address, settings stored on your device, notification permission, and error logs.",
          ],
        },
      ],
    },
    {
      id: "sources",
      title: "Where it comes from",
      blocks: [
        "Mostly from you. Some comes from other users (for example a receiver’s details from a sender, ratings and reports), from identity-verification providers and government databases such as NIMC and FRSC when we check drivers and riders, from Paystack, and from your device.",
      ],
    },
    {
      id: "why",
      title: "Why we use it, and our legal basis",
      blocks: [
        {
          list: [
            "To run the service: accounts, offers, matching, navigation, chat, receipts and support. Basis: our contract with you.",
            "To suggest fares and estimate arrival times. Basis: legitimate interests.",
            "To verify drivers and riders and keep them verified. Basis: legal obligation and legitimate interests; explicit consent for face data.",
            "For safety: SOS, trip sharing, investigating reports, and preventing fraud. Basis: legitimate interests, and vital interests in an emergency.",
            "To process wallet payments and keep financial records. Basis: contract and legal obligation.",
            "To send trip updates, reminders and important notices. Basis: contract.",
            "To send offers and news, only if you agree. You can opt out at any time. Basis: consent.",
            "To improve Maza-Maza, using combined or de-identified data where we can. Basis: legitimate interests.",
            "To meet legal requirements and respond to lawful requests. Basis: legal obligation.",
          ],
        },
      ],
    },
    {
      id: "sharing",
      title: "Who we share it with",
      blocks: [
        {
          list: [
            "Other users, only what a trip needs. Drivers and riders see the customer’s first name, pickup and drop-off. Customers see the driver’s or rider’s first name, rating, bank account for transfers, vehicle, plate number and live location during the trip. Receivers see the rider’s first name, vehicle, plate number, position and arrival time. Phone numbers stay private in chat.",
            "People you choose: anyone you send a trip link, live-location link or SOS message to.",
            "Service providers who work for us under contract: cloud hosting and database (Google Firebase / Google Cloud, and our server host [provider]), payments (Paystack), identity verification ([provider]), one-time codes by SMS ([provider]), maps and routing (OpenStreetMap-based services [and Google Maps]), and email ([provider]).",
            "Police, courts or regulators, when the law requires it or to protect someone’s life or safety.",
            "A buyer or successor if Maza-Maza is sold or merged, with the same protections.",
          ],
        },
        "We do not sell your personal data.",
      ],
    },
    {
      id: "transfers",
      title: "Transfers outside Nigeria",
      blocks: [
        "Some of our providers store data outside Nigeria. We only transfer personal data in ways the NDPA allows, for example to countries with adequate protection, under contracts with protective terms, or with your consent.",
        { note: "Confirm the transfer basis for each provider, and choose the Firebase data region." },
      ],
    },
    {
      id: "retention",
      title: "How long we keep it",
      blocks: [
        {
          list: [
            "Account details: while your account is open, then [period].",
            "Trip and delivery records, including agreed prices: [period], for disputes, safety and tax.",
            "Driver and rider verification documents: while they drive or ride with us, then [period].",
            "Chat messages: [period] after the trip.",
            "Detailed location history: [period], beyond what is kept in the trip record.",
            "Live-location links: positions are deleted [period] after the link ends.",
            "Safety reports and SOS alerts: [period].",
          ],
        },
        "When the period ends, we delete the data or make it anonymous.",
      ],
    },
    {
      id: "security",
      title: "How we protect it",
      blocks: [
        "We use encryption in transit (HTTPS), access controls, and hashing for passwords. Verification documents are seen only by approved staff. If a personal data breach puts your rights at risk, we will tell the Nigeria Data Protection Commission (NDPC) and you, as the NDPA requires.",
      ],
    },
    {
      id: "rights",
      title: "Your rights",
      blocks: [
        "Under the NDPA you can:",
        {
          list: [
            "ask what personal data we hold about you and get a copy",
            "ask us to correct it, or to delete it",
            "ask us to restrict how we use it, or object to how we use it, including for marketing",
            "get your data in a portable format",
            "withdraw consent at any time, for example for your face check or marketing",
            "not be subject to a decision based only on automated processing that significantly affects you",
            "complain to the Nigeria Data Protection Commission (ndpc.gov.ng)",
          ],
        },
        "To use these rights, email [dpo email]. We may need to confirm who you are first. We’ll reply within [the time the law requires]. Some data we must keep by law, for example payment records.",
      ],
    },
    {
      id: "automated",
      title: "Automated decisions",
      blocks: [
        "Suggested fares, arrival times and matching are worked out automatically, but you and the driver decide whether to agree a trip. Fraud and safety checks may flag an account automatically. A person reviews before we close an account.",
      ],
    },
    {
      id: "device",
      title: "Location settings and data on your device",
      blocks: [
        "The app stores some data on your device so it works, such as your session, settings and recent places. We don’t use advertising cookies.",
        "You can turn off location for Maza-Maza in your browser settings. You can then type addresses instead, but live location, trip tracking and SOS location won’t work.",
      ],
    },
    {
      id: "children",
      title: "Children",
      blocks: ["Maza-Maza is only for people aged 18 and over. If we learn that we hold data about someone under 18, we will delete it."],
    },
    {
      id: "changes",
      title: "Changes to this policy",
      blocks: ["We will tell you in the app before an important change to this policy takes effect."],
    },
    {
      id: "contact",
      title: "Contact us",
      blocks: ["Data Protection Officer, [Company legal name], [address], Port Harcourt, Rivers State. Email: [dpo email]."],
    },
  ],
};

/** Open questions for counsel that apply to both documents. */
export const COUNSEL_NOTES: string[] = [
  "Fill in the company details: legal name, RC number, registered address, support email and phone, and the DPO's contact.",
  "NDPA: whether Maza-Maza must register with the NDPC as a data controller of major importance; appointing the DPO; a data protection impact assessment for location tracking and face data; and filing duties under the NDPC's General Application and Implementation Directive (GAID) 2025.",
  "Explicit consent wording and flow for face data (driver selfie and liveness checks, and the optional customer face check).",
  "Retention periods for each data type in the Privacy Policy.",
  "Processor agreements and transfer basis for each provider. The identity-verification and SMS code providers are still being chosen. Google sign-in also shares data with Google, which acts for itself there.",
  "Process for handling police and regulator data requests.",
  "Product follow-ups the documents assume: an in-app 'delete my account' option, and a marketing opt-in, both still to build.",
];
