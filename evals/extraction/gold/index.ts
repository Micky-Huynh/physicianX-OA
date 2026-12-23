import { goldSchema, type Aliases, type Gold } from "../score";
import aliasesJson from "./aliases.json";
import cv01 from "./cv-01.json";
import cv02 from "./cv-02.json";
import cv03 from "./cv-03.json";

export const golds: Gold[] = [cv01, cv02, cv03].map((g) => goldSchema.parse(g));
export const aliases: Aliases = aliasesJson;
