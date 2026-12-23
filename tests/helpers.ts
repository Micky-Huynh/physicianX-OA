import type { Draft } from "@/lib/draft";
import type { Profile } from "@/lib/profile";

type Values = { [K in keyof Profile]?: Profile[K]["value"] };

/** Hand-written test profile. Omitted fields are unknown; listed ones are confirmed and complete. */
export function makeProfile(values: Values): Profile {
  const f = (key: keyof Profile) => {
    const value = values[key] ?? null;
    return {
      value,
      state: value === null ? "unknown" : "confirmed",
      origin: "user",
      evidence: [],
      complete: value !== null,
    };
  };
  const keys: (keyof Profile)[] = [
    "specialty", "subspecialties", "fellowships", "boards", "licences", "experience",
    "skills", "languages", "visaNeeds", "visaEligibility", "preferredStates", "tentativeStates", "employmentTypes",
  ];
  return Object.fromEntries(keys.map((k) => [k, f(k)])) as unknown as Profile;
}

export const camille = () =>
  makeProfile({
    specialty: "Cardiology",
    subspecialties: ["Noninvasive Cardiology"],
    fellowships: ["Cardiovascular Disease"],
    boards: [{ discipline: "Cardiovascular Disease", status: "certified" }],
    licences: [{ state: "NY", status: "active" }],
    experience: [
      { title: "Staff Cardiologist", kind: "attending", specialty: "Cardiology", focus: "Noninvasive Cardiology", start: "2021-07", end: null },
    ],
    skills: ["Transthoracic echocardiography (level III)", "TEE", "Stress echocardiography", "exercise stress testing", "Direct-current cardioversion"],
    languages: ["English", "French"],
    visaNeeds: ["tn"],
    preferredStates: ["NY", "MA"],
    employmentTypes: ["full_time", "locum_tenens"],
  });

/** A model draft that found nothing. */
export function emptyDraft(): Draft {
  const s = () => ({ items: [], quotes: [], uncertain: null });
  return {
    isPhysicianCv: true,
    specialty: s(), subspecialties: s(), fellowships: s(), boards: s(), licences: s(), experience: s(),
    skills: s(), languages: s(), visaNeeds: s(), visaEligibility: s(), preferredStates: s(), tentativeStates: s(), employmentTypes: s(),
  };
}
