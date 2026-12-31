import { campaignFields, hasCampaign, type CampaignFields } from '@irl/shared';

// The campaign of the link that opened the app; kept in memory only and sent with analytics if the person allows it.
let campaign: CampaignFields = {};

export function noteCampaign(url: string) {
  const found = campaignFields(url);
  if (hasCampaign(found)) campaign = found;
}

export const currentCampaign = () => campaign;
