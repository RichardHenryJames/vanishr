import assert from 'node:assert/strict';
import { test } from 'node:test';
import { campaignFields, hasCampaign } from '../src/index';

test('campaign fields come from the landing link only', () => {
  assert.deepEqual(campaignFields('https://irl.example/blr?utm_source=instagram&utm_medium=paid&utm_campaign=new+year%202027&x=1#top'), {
    utmSource: 'instagram',
    utmMedium: 'paid',
    utmCampaign: 'new year 2027',
  });
  assert.equal(hasCampaign(campaignFields('/blr/events/jam')), false);
  assert.equal(campaignFields('?utm_source=%E0%A4%A').utmSource, null, 'a broken escape is ignored');
});
