// The clinic opened on 1 December 2011.
//
// - The band on the home page is permanent: its number of years is worked out
//   from the opening date each time the site is built.
// - The ribbon above the menu and the card in the corner only show while
//   celebrating (`celebrateFrom` to the end of `celebrateUntil`, India time).
//   They check the date in the visitor's browser, so they switch themselves off
//   on time even if the site isn't redeployed. For a future anniversary, change
//   these two dates.

export const anniversary = {
  opened: "2011-12-01",
  openedLabel: "1 December 2011",
  openedYear: 2011,
  celebrateFrom: "2026-12-01",
  celebrateUntil: "2026-12-31",
  /** Towns named in the band. */
  towns: ["Kashipur", "Jaspur", "Bazpur", "Ramnagar"],
};

const IST = "+05:30";
const start = Date.parse(`${anniversary.celebrateFrom}T00:00:00${IST}`);
const end = Date.parse(`${anniversary.celebrateUntil}T23:59:59${IST}`);

/** True while the ribbon and card should show. */
export function isCelebrating(now = Date.now()) {
  return now >= start && now <= end;
}

/** Whole years since the clinic opened. */
export function yearsOpen(now = new Date()) {
  const [year, month, day] = anniversary.opened.split("-").map(Number);
  const beforeAnniversary =
    now.getMonth() + 1 < month || (now.getMonth() + 1 === month && now.getDate() < day);
  return now.getFullYear() - year - (beforeAnniversary ? 1 : 0);
}
