// actions.json: lets Blink clients turn a shared /t/<mint> link into the Cool-Off Action.
import { ACTION_HEADERS } from './api/actions/cool.js';

export const onRequest = () => new Response(JSON.stringify({
  rules: [
    { pathPattern: '/t/*', apiPath: '/api/actions/cool?mint=*' },
    { pathPattern: '/api/actions/**', apiPath: '/api/actions/**' },
  ],
}), { headers: ACTION_HEADERS });
