#!/usr/bin/env node
// Rolls a release back, then checks what a device is now served.
import { expectOk, query } from './lib/api.mjs';
import { apiBase, CliError, DEFAULT_TOKEN_ENV, findCertificate, options, publisherToken, required, run } from './lib/cli.mjs';
import { fetchManifest, verifySignature } from './lib/protocol.mjs';

const USAGE = `Usage: node scripts/ota-self/rollback.mjs --api <https base> (--release <id> | --runtime <fp> --platform android|ios --channel <name>)
         [--mode previous|embedded] [--scope group|release] [--cert <certificate>] [--token-env ${DEFAULT_TOKEN_ENV}] [--json]
  --release   the release to roll back; without it, the one being served for --runtime, --platform and --channel
  --mode      previous: serve the release before it again; embedded: go back to the bundle inside the app
              (default: the server's irl.ota.rollback-mode)
  --scope     group (default): also the other platform published with it; release: only this one`;

await run(async () => {
  const args = options(
    {
      api: { type: 'string' }, release: { type: 'string' }, runtime: { type: 'string' }, platform: { type: 'string' }, channel: { type: 'string' },
      mode: { type: 'string' }, scope: { type: 'string' }, cert: { type: 'string' }, 'token-env': { type: 'string' }, json: { type: 'boolean' },
    },
    USAGE,
  );
  const base = apiBase(required(args, 'api'));
  const token = publisherToken(args['token-env']);
  const certificate = findCertificate(args.cert);

  let id = args.release;
  if (!id) {
    const { runtime, platform, channel } = { runtime: required(args, 'runtime'), platform: required(args, 'platform'), channel: required(args, 'channel') };
    const active = await expectOk(base, `/v1/ota/releases${query({ runtime, platform, channel, status: 'active', limit: 1 })}`, { token });
    if (!active.releases.length) throw new CliError('Nothing is being served for that runtime, platform and channel', 2);
    if (active.releases[0].kind === 'rollback') throw new CliError('Already rolled back to the embedded update; publish a new release instead', 2);
    id = active.releases[0].id;
  }
  const body = {};
  if (args.mode) body.mode = args.mode;
  if (args.scope) body.scope = args.scope;
  const result = await expectOk(base, `/v1/ota/releases/${encodeURIComponent(id)}/rollback`, {
    token, method: 'POST', body: JSON.stringify(body), contentType: 'application/json',
  });

  const served = [];
  for (const release of result.created) {
    const client = { platform: release.platform, runtime: release.runtimeVersion, channel: release.channel, expectSignature: Boolean(certificate) };
    const reply = await fetchManifest(base, client);
    const expected = release.kind === 'rollback' ? reply.directive?.type === 'rollBackToEmbedded' : reply.manifest?.id === release.id;
    if (!expected) throw new CliError(`Rolled back, but ${release.platform} is not being served the expected response`, 3);
    if (certificate) {
      try {
        verifySignature(reply.parts[0], certificate.certificate);
      } catch (error) {
        throw new CliError(`Rolled back, but ${error.message}`, 3);
      }
    }
    served.push(`${release.platform} ${release.channel}: ${release.kind === 'rollback' ? 'devices return to the embedded update' : `devices get ${release.id}`}`);
  }
  if (args.json) {
    console.log(JSON.stringify(result));
    return;
  }
  for (const release of result.rolledBack) console.log(`Rolled back ${release.platform} ${release.id}`);
  if (result.fellBackToEmbedded) console.log('There was no earlier release, so the embedded update is used.');
  if (!result.created.length) console.log('That release was not being served, so what devices get did not change.');
  for (const line of served) console.log(line);
});
