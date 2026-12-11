// lib/petition/proposal.ts
// The Driver Payload Pilot Proposal, as shown in the pop-out on the petition page. Mirrors the PDF in
// public/driver-payload-pilot-proposal.pdf. Edit both together.

export const PROPOSAL_TITLE = "Driver Payload Pilot Proposal";
export const PROPOSAL_SUBTITLE = "A 60-day pilot to haul more, safely, on the trips we already run";
export const PROPOSAL_PDF = "/driver-payload-pilot-proposal.pdf";

export const PROPOSAL_MEMO: [string, string][] = [
  ["To", "Gemini Motor Transport management"],
  ["From", "Participating drivers · Contact: Seth Perry, sethnperry@gmail.com, (239) 233-9889"],
  ["Re", "Request to approve a 60-day driver payload pilot, and to review its results afterward"],
];

export const PROPOSAL_INTRO: string[] = [
  "Every load is a judgment call. Fuel weight shifts with product, terminal and temperature, trucks differ, and no one hands the driver an exact volume before loading. If the call is wrong, the driver pays the ticket and carries it on their DOT record, so leaving a margin is the responsible choice. Safely narrowing that margin takes extra knowledge, care and experience shared among drivers, and it brings a more cohesive crew and better productivity with it. We are willing to do that work for 60 days at no cost to the Company, to show what safe, strategic loading can add. The pilot is the proof; only afterward will we ask the Company to price the result.",
  "A gallon that rides on a load already going out needs no extra truck or trip. We want to find those gallons safely and show the Company what they are worth before asking for anything.",
];

export const PROPOSAL_BULLETS: [string, string][] = [
  ["Simple to run.", "The Company measures results from its own load and delivery records. Drivers do no math in the field."],
  ["Nothing to buy.", "No new equipment or software is required, and no change to Logistics procedures."],
  ["No cost during the pilot.", "No pay changes during the 60 days. Any later pay is decided at the review."],
  ["Tested before it is kept.", "At day 60, drivers present what they recorded during the pilot, and the Company is invited to compare it with its own records."],
];

export const PROPOSAL_ASK: string[] = [
  "At the review, drivers will ask for $0.05 per net gallon above the floor. For example, 200 gallons above the floor on one load would be worth $10.",
  "After day 60, drivers will ask the Company to consider two things, both based on the pilot results: $0.05 per net gallon above the floor and a $3 per hour increase to each driver's current base rate, separate from and in addition to the regular annual increase.",
  "Why we ask for more pay. Much of the time lost in this work is learned the hard way, one driver at a time. When terminals or delivery locations cause long delays, each truck can end up learning about them separately, by sitting in the same delay, because the few reports that matter to a driver are buried among many that don't, and can't safely be read while driving. Drivers who share verified conditions, and receive only the ones that affect their own run, stop repeating each other's lessons. During the pilot, drivers may have visibility of each other's loads and routes when and where paths cross. Drivers will pass along time-sensitive field conditions in order to better coordinate and avoid time-consuming delays. Logistics ultimately confirms or approves all changes. We expect fewer wasted miles and less waiting, and a cooperative crew in a job that is otherwise done alone. We can't price that gain in advance. The pilot will show it, which is why we ask after the pilot, not before.",
];

export const AGREEMENT_INTRO = "This Driver Payload Pilot Agreement is between Gemini Motor Transport (\"Company\") and each participating driver (\"Driver\").";

export type Clause = { n: string; t: string; lead?: string };
export type Section = { n: number; title: string; clauses: Clause[] };

export const AGREEMENT: Section[] = [
  { n: 1, title: "Term", clauses: [
    { n: "1.1", t: "The pilot runs for 60 days beginning on the later of ________ and the 14th day after the Company signs below (\"Effective Date\")." },
    { n: "1.2", t: "It continues past day 60 only by written agreement. Either side may end it with 14 days' written notice. Pay already earned is still paid." },
    { n: "1.3", t: "Drivers may begin recording their own loads before the Effective Date. Nothing recorded earlier is paid." },
  ] },
  { n: 2, title: "Eligibility", clauses: [
    { n: "2.1", t: "Participation is voluntary and open to company drivers. No app or purchase is required." },
  ] },
  { n: 3, title: "Definitions", clauses: [
    { n: "3.1", t: "Net gallons: gallons corrected to 60°F, as shown on the bill of lading." },
    { n: "3.2", t: "Floor: the net gallons per load, by product, above which gallons are counted." },
    { n: "3.3", t: "Planned preload: a load the Company schedules for one driver to load and another to deliver." },
  ] },
  { n: 4, title: "Floors", clauses: [
    { n: "4.1", t: "There is one floor for each product, the same for all drivers and all seasons. Floors are fixed limits, not averages, and do not change during the pilot. They are listed in Addendum A, which is part of this agreement." },
    { n: "4.2", t: "Each floor is the net gallons that fit at 80,000 lb gross vehicle weight, using a standard tare of 25,500 lb, including a standard saddle fuel load, and the heaviest typical gravity for the product. The standard tare only sets pay and never determines legal weight. Actual truck weights differ, and drivers accept that." },
    { n: "4.3", t: "A product not listed uses the formula in Addendum A, with its gravity agreed in writing before it is counted." },
    { n: "4.4", lead: "Gross and net gallons.", t: "The meter and loading screen show gross gallons, which change with fuel temperature. Pay uses net gallons, the same fuel corrected to 60°F, printed on the bill of lading beside the gross. Drivers load by gross as usual, and gross and net will differ by a few percent. For example, a diesel load at the weight limit is about 7,460 net gallons, whether it reads about 7,290 gross in a cold January or about 7,540 gross in a hot August." },
    { n: "4.5", lead: "Why net.", t: "Net gallons track the weight of the fuel, and the legal weight limit is the same everywhere, so one floor is fair in every season and location." },
  ] },
  { n: 5, title: "Pay during and after the pilot", clauses: [
    { n: "5.1", t: "No pay is added or changed during the pilot. Regular pay continues as usual." },
    { n: "5.2", t: "Gallons above the floor are counted load by load and recorded for the review. A load below the floor never offsets another load." },
    { n: "5.3", t: "A split load's floor is prorated by each product's share of the load's net gallons. Illustration only: with floors of 7,500 diesel and 8,700 gasoline, a 60/40 load has a floor of 7,980. Delivering 8,180 is 200 gallons above the floor." },
    { n: "5.4", t: "Loads limited by terminal allocation, order size or any other cause count only gallons above the floor. There is no penalty." },
    { n: "5.5", t: "Any payment approved at the review applies from the date it is approved." },
    { n: "5.6", t: "Pay is per gallon, so earnings follow the gallons on the loads a driver is assigned. Short-run and long-run shifts differ in loads per day. The Company and drivers accept that difference as fair compensation for the additional effort. The floor and rate are the same for every run." },
    { n: "5.7", lead: "Limiting factors.", t: "Both sides understand and accept that some equipment and routes may limit how much a load can carry, and that other limiting factors, known and unknown, may or may not apply. Examples are tank wagons, drom tanks, drop tanks, pup trailers and ISO tanks, which can fill by volume before weight, and bridge, axle and state weight rules that replace the standard limit. These are not penalized, and loads they limit count only gallons above the floor, as in 5.4. Either side may raise a limiting factor at the review, and 9.2 governs any change to a floor." },
  ] },
  { n: 6, title: "Who is credited", clauses: [
    { n: "6.1", t: "Credit goes to the driver who delivers the load. This keeps anyone from gaining by loading more than will fit and leaving another driver to finish the delivery." },
    { n: "6.2", t: "On a planned preload, the loading and delivering drivers split the credit equally." },
    { n: "6.3", t: "On any other load that does not fit and is finished by another driver, the load is figured once, on total delivered gallons, and all the credit goes to the driver who completes delivery." },
    { n: "6.4", t: "Only delivered gallons count." },
  ] },
  { n: 7, title: "Safety and compliance", clauses: [
    { n: "7.1", t: "Legal weight limits, compartment capacities, Company policy and safety procedures govern every load. No driver is required or expected to load above the floor." },
    { n: "7.2", t: "Gallons that put a vehicle over its legal weight, or a compartment over its capacity, are not counted." },
    { n: "7.3", t: "The driver who loaded is responsible for any overweight or overfill violation and pays any overweight ticket issued to the driver. This pilot adds no pay forfeiture or other penalty." },
  ] },
  { n: 8, title: "Records and disputes", clauses: [
    { n: "8.1", t: "The Company measures results from its own load and delivery records." },
    { n: "8.2", t: "Drivers receive a load-by-load statement of counted gallons." },
    { n: "8.3", t: "A Driver may dispute a statement within 7 days. The Company will answer in writing within 14 days." },
  ] },
  { n: 9, title: "Review at day 60", clauses: [
    { n: "9.1", t: "At day 60, drivers using the pilot tools will present summarized records from the pilot period: average net gallons per load by product, wasted trips, time lost for any reason, such as terminal delays, outages, lines or store waits, and any violations. The Company is invited to compare these with its own records and share what it chooses." },
    { n: "9.2", t: "Both sides will then decide to continue, change or end the pilot. A floor changes only between periods, with the reason published." },
    { n: "9.3", t: "The Company will complete a written review within 30 days after day 60. Drivers will request $0.05 per net gallon above the floor and a $3 per hour increase to each driver's current base rate, separate from and in addition to the regular annual increase. This agreement does not promise any payment or increase." },
  ] },
  { n: 10, title: "ProTankr app and disclosure", clauses: [
    { n: "10.1", t: "Tools such as ProTankr, a phone app that helps bulk liquid drivers plan loads and share what they learn, will be made available to participating drivers to aid this effort. Use is optional and does not affect eligibility or pay." },
    { n: "10.2", t: "Pilot participants receive it free for the pilot. Afterward, drivers may buy it or the Company may license it." },
    { n: "10.3", lead: "Disclosure:", t: "Seth Perry, a Company driver and an author of this proposal, developed ProTankr and has a financial interest in it, including a pending patent application on related methods." },
    { n: "10.4", t: "Taking part in this pilot does not require the Company to use, license or pay for ProTankr or any related method, and transfers no rights to anyone." },
  ] },
  { n: 11, title: "General", clauses: [
    { n: "11.1", t: "This pilot does not change anyone's employment status or any other pay or benefit." },
    { n: "11.2", t: "Changes to these terms must be in writing." },
  ] },
  { n: 12, title: "Field information", clauses: [
    { n: "12.1", t: "The Company acknowledges that participating drivers will share terminal and store conditions, such as allocation, lines, outages and closures, with each other, only when safely parked. Drivers may also see each other's loads and routes where paths cross, through the tools used in the pilot." },
    { n: "12.2", t: "Shared reports and visibility are information, not instructions. Logistics decisions control, and Logistics alone changes official sourcing." },
    { n: "12.3", t: "Drivers continue to report conditions to Logistics as usual." },
    { n: "12.4", t: "The Company will not discipline a driver for a good-faith report." },
  ] },
];

export const ADDENDUM_FORMULA = "Formula. Floor (net gallons at 60°F) = (80,000 lb − 25,500 lb) ÷ pounds per gallon. Pounds per gallon = 8.3372 × specific gravity, and specific gravity = 141.5 ÷ (131.5 + API). Products rated by specific gravity, such as DEF, skip the API step. Each floor below uses the lowest (heaviest) API gravity, or the specific gravity, assumed for the product. Assumed gravities will be confirmed against actual terminal tickets and fixed in writing before the Effective Date.";

// [product, description, assumed min API / SG, lb per gallon, floor in net gallons]
export const ADDENDUM_ROWS: [string, string, string, string, string][] = [
  ["Diesel, ULSD No. 2 (clear)", "Retail diesel", "API 30", "7.305", "7,461"],
  ["Diesel, ULSD No. 2 (dyed, off-road)", "Same fuel, dyed", "API 30", "7.305", "7,461"],
  ["Diesel, winter blend", "Blend of No. 1 and No. 2", "API 32", "7.215", "7,553"],
  ["Diesel No. 1 / Kerosene K-1", "Lighter, heating and winter use", "API 40", "6.879", "7,923"],
  ["Biodiesel blend B5", "5% B100 in ULSD", "SG 0.877 (blend)", "7.310", "7,455"],
  ["Biodiesel blend B20", "20% B100 in ULSD", "SG 0.879 (blend)", "7.328", "7,437"],
  ["Biodiesel B100", "Neat biodiesel", "SG 0.89", "7.420", "7,345"],
  ["Gasoline, regular 87 (E10)", "Includes up to 10% ethanol", "API 55", "6.326", "8,616"],
  ["Gasoline, midgrade 89", "", "API 54.5", "6.343", "8,593"],
  ["Gasoline, premium 91 to 93", "", "API 54", "6.360", "8,570"],
  ["Gasoline, ethanol-free (E0)", "Recreational fuel", "API 55", "6.326", "8,616"],
  ["Ethanol E85", "Ethanol-gasoline blend", "SG 0.79", "6.586", "8,275"],
  ["Ethanol, denatured (E98 to E100)", "Blending stock", "SG 0.795", "6.628", "8,223"],
  ["Diesel exhaust fluid (DEF)", "Urea solution, rated by SG", "SG 1.09", "9.088", "5,997"],
];
export const ADDENDUM_NOTES = "Notes. Blend gravities are volume-weighted from the diesel and B100 gravities above. A floor is a fixed physical limit, not an average, and does not change during the pilot. Adding a product, or correcting a gravity, requires written agreement and applies only from that date.";
