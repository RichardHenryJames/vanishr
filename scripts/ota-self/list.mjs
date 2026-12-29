#!/usr/bin/env node
// Lists releases, newest first.
import { expectOk, query } from './lib/api.mjs';
import { apiBase, DEFAULT_TOKEN_ENV, options, publisherToken, required, run } from './lib/cli.mjs';

const USAGE = `Usage: node scripts/ota-self/list.mjs --api <https base> [--runtime <fingerprint>] [--platform android|ios] [--channel <name>]
         [--status active|superseded|rolled_back] [--limit 50] [--token-env ${DEFAULT_TOKEN_ENV}] [--json]`;

await run(async () => {
  const args = options(
    {
      api: { type: 'string' }, runtime: { type: 'string' }, platform: { type: 'string' }, channel: { type: 'string' }, status: { type: 'string' },
      limit: { type: 'string' }, 'token-env': { type: 'string' }, json: { type: 'boolean' },
    },
    USAGE,
  );
  const base = apiBase(required(args, 'api'));
  const { runtime, platform, channel, status, limit } = args;
  const result = await expectOk(base, `/v1/ota/releases${query({ runtime, platform, channel, status, limit })}`, { token: publisherToken(args['token-env']) });
  if (args.json) {
    console.log(JSON.stringify(result));
    return;
  }
  if (!result.releases.length) console.log('No releases.');
  for (const r of result.releases) {
    console.log(`${r.createdAt}  ${r.status.padEnd(11)} ${r.kind.padEnd(8)} ${r.platform.padEnd(7)} ${r.channel.padEnd(16)} ${r.runtimeVersion}  ${r.id}  ${r.message ?? ''}`);
  }
});
