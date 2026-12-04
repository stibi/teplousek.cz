// Vstupní bod Workeru. Smí exportovat jen handler, proto je logika v gate.ts.
import { handle, type Env } from './gate.ts';

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handle(request, env);
  },
};
