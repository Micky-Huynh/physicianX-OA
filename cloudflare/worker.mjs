import app from "../.open-next/worker.js";
import { guard } from "./guard";

const worker = {
  fetch: (request, env, ctx) => guard(request, env, (r) => app.fetch(r, env, ctx)),
};
export default worker;
