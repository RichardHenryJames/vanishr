import type { Lang } from '@irl/shared';

/** Hand-written copy for category landing pages. Each page says something of its own; nothing is generated filler. */

type Pair = Record<Lang, string>;

const CATEGORY_COPY: Record<string, { title: Pair; intro: Pair }> = {
  'music-concerts': {
    title: { en: 'Concerts and live music', hi: 'कॉन्सर्ट और लाइव म्यूज़िक' },
    intro: { en: 'Live bands, club nights and concerts in {city}, from small rooms to big stages.', hi: '{city} के लाइव बैंड, क्लब नाइट और कॉन्सर्ट, छोटे ठिकानों से बड़े मंच तक।' },
  },
  nightlife: {
    title: { en: 'Nightlife', hi: 'नाइटलाइफ़' },
    intro: { en: 'Where {city} goes after dark: pubs, breweries, DJ nights and late tables.', hi: 'अँधेरा होते ही {city} कहाँ जाता है: पब, ब्रुअरी, डीजे नाइट और देर रात की महफ़िलें।' },
  },
  'food-cafes': {
    title: { en: 'Food and cafes', hi: 'खाना-पीना और कैफ़े' },
    intro: { en: 'Cafes, food walks, brunches and pop-ups worth crossing {city} for.', hi: '{city} के कैफ़े, फ़ूड वॉक, ब्रंच और पॉप-अप, जिनके लिए पूरा शहर पार करना बनता है।' },
  },
  comedy: {
    title: { en: 'Comedy shows', hi: 'कॉमेडी शो' },
    intro: { en: 'Stand-up, improv and open mics in {city}. Bring the friends who laugh loudest.', hi: '{city} में स्टैंड-अप, इम्प्रोव और ओपन माइक। खुलकर हँसने वाले दोस्त साथ लाइए।' },
  },
  'sports-fitness': {
    title: { en: 'Sports and fitness', hi: 'खेल और फ़िटनेस' },
    intro: { en: 'Runs, rides, courts and classes in {city} for every level.', hi: '{city} में दौड़, साइकिल राइड, कोर्ट और क्लास, हर स्तर के लिए।' },
  },
  'tech-startups': {
    title: { en: 'Tech and startup meetups', hi: 'टेक और स्टार्टअप मीटअप' },
    intro: { en: 'Meetups, demo nights and hack days where the builders of {city} compare notes.', hi: 'मीटअप, डेमो नाइट और हैक डे, जहाँ {city} के बिल्डर अपने तजुर्बे बाँटते हैं।' },
  },
  'art-culture': {
    title: { en: 'Art and culture', hi: 'कला और संस्कृति' },
    intro: { en: 'Galleries, theatre, museums and heritage walks across {city}.', hi: '{city} की गैलरी, थिएटर, संग्रहालय और हेरिटेज वॉक।' },
  },
  'travel-outdoors': {
    title: { en: 'Outdoors and day trips', hi: 'आउटडोर और छोटी यात्राएँ' },
    intro: { en: 'Treks, lakes, viewpoints and day trips in and around {city}.', hi: '{city} और आसपास के ट्रेक, झीलें, व्यू पॉइंट और एक दिन की सैर।' },
  },
  workshops: {
    title: { en: 'Workshops', hi: 'वर्कशॉप' },
    intro: { en: 'Pottery, cooking, photography and more: learn something new in {city}.', hi: 'पॉटरी, कुकिंग, फ़ोटोग्राफ़ी और बहुत कुछ: {city} में कुछ नया सीखिए।' },
  },
  networking: {
    title: { en: 'Networking meetups', hi: 'नेटवर्किंग मीटअप' },
    intro: { en: 'Meet people inside and outside your field at relaxed mixers in {city}.', hi: '{city} के आरामदेह मिक्सर में अपने काम के और उससे बाहर के लोगों से मिलिए।' },
  },
  'college-events': {
    title: { en: 'College fests and events', hi: 'कॉलेज फ़ेस्ट और इवेंट' },
    intro: { en: 'Fests, competitions and campus nights happening around {city}.', hi: '{city} के आसपास के फ़ेस्ट, प्रतियोगिताएँ और कैंपस नाइट।' },
  },
  'free-activities': {
    title: { en: 'Free things to do', hi: 'मुफ़्त में घूमने-करने की चीज़ें' },
    intro: { en: 'Parks, markets, walks and events in {city} that cost nothing at all.', hi: '{city} के पार्क, बाज़ार, सैर और इवेंट, जिनमें एक रुपया भी नहीं लगता।' },
  },
};

const fill = (text: string, city: string) => text.replaceAll('{city}', city);

/** For a city with no introduction of its own (the hand-written ones are in the database, `City.intro`). */
export function fallbackCityIntro(locale: Lang, city: string): string {
  return fill(locale === 'hi' ? '{city} के इवेंट, घूमने की जगहें और वहाँ जाने वाले लोग, सब एक जगह।' : 'Events, hangouts and the people going to them in {city}.', city);
}

export function categoryTitle(id: string, locale: Lang, fallback: string): string {
  return CATEGORY_COPY[id]?.title[locale] ?? fallback;
}

export function categoryIntro(id: string, locale: Lang, city: string, name: string): string {
  const copy = CATEGORY_COPY[id]?.intro[locale];
  return copy ? fill(copy, city) : fill(locale === 'hi' ? `{city} में ${name} से जुड़े इवेंट और जगहें।` : `${name} events and places in {city}.`, city);
}
