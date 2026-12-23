import { jobs } from "./jobs";
import { STATE_NAMES } from "./us-states";

export const PROVINCE_NAMES: Record<string, string> = {
  AB: "Alberta", BC: "British Columbia", MB: "Manitoba", NB: "New Brunswick", NL: "Newfoundland and Labrador",
  NT: "Northwest Territories", NS: "Nova Scotia", NU: "Nunavut", ON: "Ontario", PE: "Prince Edward Island",
  QC: "Quebec", SK: "Saskatchewan", YT: "Yukon",
};
export const PROVINCES = Object.keys(PROVINCE_NAMES);

/** Every place a physician can say they'd work. Licences still use US states only. */
export const PLACE_NAMES: Record<string, string> = { ...STATE_NAMES, ...PROVINCE_NAMES };

/** True when someone chose only provinces and no job is in one, which would otherwise make low scores a puzzle. */
export const hasOnlyProvincesWithoutJobs = (places: readonly string[]) =>
  places.length > 0 && places.every((p) => p in PROVINCE_NAMES) && !jobs.some((j) => j.location.state in PROVINCE_NAMES);
